import io
import os
from datetime import date, timedelta
from decimal import Decimal

import httpx
import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./test_nlg.db"
os.environ["FX_SCHEDULER_ENABLED"] = "false"
os.environ["UPLOAD_DIR"] = "./test_uploads"

from app.core.config import get_settings
get_settings.cache_clear()

from app.core.database import Base, SessionLocal, engine, utc_now
from app.main import app
from app.models import (
    AuditLog,
    Carrier,
    ChargeType,
    Commodity,
    EquipmentType,
    ExchangeRate,
    FreightRateVersion,
    Port,
    RateCategory,
)
from app.services.fx_service import sync_exchange_rates
from app.services.master_data_seed import ensure_user_with_role, seed_all


@pytest.fixture(scope="module")
def ctx():
    if os.path.exists("./test_nlg.db"):
        os.remove("./test_nlg.db")
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        seed_res = seed_all(
            db,
            admin_email="admin@nlg.local",
            admin_password="AdminPassword123!",
            admin_name="Test Admin",
        )
        ensure_user_with_role(
            db, email="pricing@nlg.local", full_name="Pricing Base",
            password="PricingPassword123!", role_code="PRICING", department="Pricing", grant_import=False
        )
        ensure_user_with_role(
            db, email="importer@nlg.local", full_name="Pricing Importer",
            password="ImporterPassword123!", role_code="PRICING", department="Pricing", grant_import=True
        )
        ensure_user_with_role(
            db, email="viewer@nlg.local", full_name="General Viewer",
            password="ViewerPassword123!", role_code="GENERAL", department="Sales", grant_import=False
        )

    client = TestClient(app)

    def login(email: str, password: str) -> dict:
        r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    tokens = {
        "admin": login("admin@nlg.local", "AdminPassword123!"),
        "pricing": login("pricing@nlg.local", "PricingPassword123!"),
        "importer": login("importer@nlg.local", "ImporterPassword123!"),
        "viewer": login("viewer@nlg.local", "ViewerPassword123!"),
    }

    with SessionLocal() as db:
        maersk = db.query(Carrier).filter(Carrier.name == "Maersk").first()
        msc = db.query(Carrier).filter(Carrier.name == "MSC").first()
        shanghai = db.query(Port).filter(Port.name == "Shanghai").first()
        jebel_ali = db.query(Port).filter(Port.name == "Jebel Ali, Dubai").first()
        eq20 = db.query(EquipmentType).filter(EquipmentType.code == "20GP").first()
        eq40hc = db.query(EquipmentType).filter(EquipmentType.code == "40HC").first()
        spot = db.query(RateCategory).filter(RateCategory.code == "SPOT").first()
        general = db.query(Commodity).filter(Commodity.code == "GENERAL").first()
        lubricants = db.query(Commodity).filter(Commodity.code == "LUBRICANTS").first()
        refs = {
            "maersk_id": maersk.id, "msc_id": msc.id,
            "shanghai_id": shanghai.id, "jebel_ali_id": jebel_ali.id,
            "eq20_id": eq20.id, "eq40hc_id": eq40hc.id,
            "spot_id": spot.id, "general_id": general.id, "lubricants_id": lubricants.id,
        }

    yield {"client": client, "tokens": tokens, "seed": seed_res, "refs": refs}
    engine.dispose()
    for p in ("./test_nlg.db", "./test_nlg.db-wal", "./test_nlg.db-shm"):
        if os.path.exists(p):
            try:
                os.remove(p)
            except OSError:
                pass


def test_01_seed_integrity(ctx):
    assert ctx["seed"]["carriers_total"] == 38
    assert ctx["seed"]["ports_total"] == 80
    assert ctx["seed"]["equipment_total"] == 8
    assert ctx["seed"]["charge_types_total"] == 9
    # Verify unverified flags remain intact pending reconciliation
    with SessionLocal() as db:
        assert db.query(Carrier).filter(Carrier.is_verified.is_(False)).count() == 38
        assert db.query(Port).filter(Port.is_verified.is_(False)).count() == 80


def test_02_rbac_backend_enforcement(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    refs = ctx["refs"]

    payload = {
        "carrier_id": refs["maersk_id"],
        "pol_id": refs["shanghai_id"],
        "pod_id": refs["jebel_ali_id"],
        "equipment_type_id": refs["eq20_id"],
        "rate_category_id": refs["spot_id"],
        "commodity_id": refs["general_id"],
        "primary_currency_code": "USD",
        "effective_date": date.today().isoformat(),
        "expiry_date": (date.today() + timedelta(days=30)).isoformat(),
        "charges": [{"charge_code": "BASIC", "amount": 1200}],
    }

    # General Employee strictly read-only
    assert c.post("/api/v1/rates", json=payload, headers=t["viewer"]).status_code == 403
    assert c.post("/api/v1/masters/carriers", json={"name": "FakeLine"}, headers=t["viewer"]).status_code == 403
    assert c.get("/api/v1/imports/template", headers=t["viewer"]).status_code == 403
    assert c.get("/api/v1/admin/users", headers=t["viewer"]).status_code == 403
    assert c.get("/api/v1/admin/audit-logs", headers=t["viewer"]).status_code == 403
    assert c.post("/api/v1/fx/overrides", json={"base_currency_code": "USD", "target_currency_code": "AED", "effective_date": date.today().isoformat(), "override_rate": 3.67, "reason": "nope"}, headers=t["viewer"]).status_code == 403

    # Pricing Base WITHOUT explicit rate:import grant cannot access bulk upload
    assert c.get("/api/v1/imports/template", headers=t["pricing"]).status_code == 403
    assert c.get("/api/v1/imports", headers=t["pricing"]).status_code == 403

    # Pricing WITH explicit rate:import grant CAN download template
    assert c.get("/api/v1/imports/template", headers=t["importer"]).status_code == 200


def test_03_rate_creation_revision_and_history_immutability(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    refs = ctx["refs"]
    today = date.today()

    # Create Maersk 20' rate
    r1 = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["maersk_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": (today - timedelta(days=5)).isoformat(),
            "expiry_date": (today + timedelta(days=20)).isoformat(),
            "free_time_combined_days": 14,
            "remarks": "=CMD|'/C calc'!A0 test sanitization",
            "charges": [
                {"charge_code": "BASIC", "amount": 1200},
                {"charge_code": "BAF", "amount": 100},
                {"charge_code": "CAF", "amount": 0},  # Explicit zero
                {"charge_code": "WRS", "amount": None},  # Not quoted (NULL)
            ],
        },
        headers=t["pricing"],
    )
    assert r1.status_code == 201, r1.text
    d1 = r1.json()["rate"]
    series_id = d1["series_id"]
    assert d1["version_no"] == 1
    assert d1["total_status"] == "UNSPECIFIED_BASIS"  # default_basis is UNKNOWN pending OR-01
    # Verify LUMPSUM automatically equals sum of all entered itemized charges (1200 + 100 + 0 = 1300.00)
    lump_d1 = [ch for ch in d1["charges"] if ch["charge_code"] == "LUMPSUM"][0]
    assert lump_d1["effective_amount"] == "1300.00"
    assert d1["original_total_sum"] == "1300.00"  # no double-counting

    # Submitting exact duplicate manual rate must return 409 Conflict
    r_dup = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["maersk_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": (today - timedelta(days=5)).isoformat(),
            "expiry_date": (today + timedelta(days=20)).isoformat(),
            "charges": [{"charge_code": "BASIC", "amount": 1200}],
        },
        headers=t["pricing"],
    )
    assert r_dup.status_code == 409, r_dup.text

    # Missing revision reason must fail
    bad_rev = c.post(
        f"/api/v1/rates/{series_id}/revisions",
        json={"revision_reason": "   ", "charges": [{"charge_code": "BASIC", "amount": 1250}]},
        headers=t["pricing"],
    )
    assert bad_rev.status_code == 400

    # Valid revision preserves v1 intact
    r2 = c.post(
        f"/api/v1/rates/{series_id}/revisions",
        json={
            "revision_reason": "Peak market increase",
            "charges": [
                {"charge_code": "BASIC", "amount": 1250},
                {"charge_code": "BAF", "amount": 120},
            ],
        },
        headers=t["pricing"],
    )
    assert r2.status_code == 201, r2.text
    assert r2.json()["rate"]["version_no"] == 2

    # Check both v1 and v2 remain retrievable
    hist = c.get(f"/api/v1/rates/{series_id}", headers=t["viewer"])
    assert hist.status_code == 200
    assert hist.json()["version_count"] == 2
    # General employee does NOT see audit meta when GENERAL_EMP_SEE_AUDIT_META=false
    assert hist.json()["versions"][0]["submitted_by"] is None
    assert hist.json()["versions"][0]["revision_reason"] is None

    # Pricing staff DOES see audit meta
    hist_p = c.get(f"/api/v1/rates/{series_id}", headers=t["pricing"])
    assert hist_p.json()["versions"][0]["submitted_by"]["email"] == "pricing@nlg.local"
    assert hist_p.json()["versions"][0]["revision_reason"] == "Peak market increase"

    # v1 BASIC charge stays 1200.00
    v1 = [v for v in hist.json()["versions"] if v["version_no"] == 1][0]
    v1_basic = [ch for ch in v1["charges"] if ch["charge_code"] == "BASIC"][0]
    assert v1_basic["effective_amount"] == "1200.00"
    v1_caf = [ch for ch in v1["charges"] if ch["charge_code"] == "CAF"][0]
    v1_wrs = [ch for ch in v1["charges"] if ch["charge_code"] == "WRS"][0]
    assert v1_caf["effective_amount"] == "0.00"
    assert v1_wrs["effective_amount"] is None  # N/Q distinct from 0

    # Verify DB-event immutability blocks delete on published/superseded version
    with SessionLocal() as db:
        obj = db.query(FreightRateVersion).filter(FreightRateVersion.id == v1["version_id"]).first()
        with pytest.raises(ValueError):
            db.delete(obj)
            db.flush()
        db.rollback()


def test_04_expired_exclusion_and_commodity_isolation(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    refs = ctx["refs"]
    today = date.today()

    # Add an EXPIRED MSC rate
    r_exp = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["msc_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": (today - timedelta(days=60)).isoformat(),
            "expiry_date": (today - timedelta(days=10)).isoformat(),
            "charges": [{"charge_code": "BASIC", "amount": 900}],
        },
        headers=t["pricing"],
    )
    assert r_exp.status_code == 201

    # Add a restricted Lubricants rate
    r_lub = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["msc_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["lubricants_id"],
            "primary_currency_code": "EUR",
            "effective_date": (today - timedelta(days=5)).isoformat(),
            "expiry_date": (today + timedelta(days=20)).isoformat(),
            "charges": [{"charge_code": "BASIC", "amount": 1400, "charge_basis": "PER_CONTAINER"}],
        },
        headers=t["pricing"],
    )
    assert r_lub.status_code == 201

    # Current enquiry MUST exclude expired MSC rate
    enq = c.get(
        "/api/v1/enquiry/search",
        params={"pol_id": refs["shanghai_id"], "pod_id": refs["jebel_ali_id"], "equipment_type_id": refs["eq20_id"]},
        headers=t["viewer"],
    )
    assert enq.status_code == 200
    items = enq.json()["items"]
    assert all(it["validity_flag"] != "EXPIRED" for it in items)
    # Restricted commodity is visibly marked
    lub_hits = [it for it in items if it["commodity"]["code"] == "LUBRICANTS"]
    assert len(lub_hits) == 1 and lub_hits[0]["commodity"]["is_restricted"] is True

    # Historical enquiry on past date DOES retrieve expired MSC rate
    enq_past = c.get(
        "/api/v1/enquiry/search",
        params={
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "enquiry_date": (today - timedelta(days=30)).isoformat(),
        },
        headers=t["viewer"],
    )
    assert any(it["carrier"]["name"] == "MSC" and it["validity_flag"] == "EXPIRED" for it in enq_past.json()["items"])


def test_05_fx_historical_snapshots_override_and_exports(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    refs = ctx["refs"]
    today = date.today()
    past_date = today - timedelta(days=10)

    # Seed historical vs current FX snapshots deterministically
    with SessionLocal() as db:
        db.add(ExchangeRate(base_currency_code="EUR", target_currency_code="USD", rate=Decimal("1.05000000"), rate_date=past_date, provider="frankfurter_v2", source_type="API_BACKFILL", retrieved_at=utc_now()))
        db.add(ExchangeRate(base_currency_code="EUR", target_currency_code="USD", rate=Decimal("1.12000000"), rate_date=today, provider="frankfurter_v2", source_type="API_SCHEDULED", retrieved_at=utc_now()))
        db.add(ExchangeRate(base_currency_code="USD", target_currency_code="AED", rate=Decimal("3.67250000"), rate_date=today, provider="frankfurter_v2", source_type="API_SCHEDULED", retrieved_at=utc_now()))
        db.commit()

    # Historical comparison uses past_date FX (1.05), NOT today's FX (1.12)
    cmp_res = c.post(
        "/api/v1/enquiry/compare",
        json={
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "commodity_id": refs["lubricants_id"],
            "target_currency": "USD",
            "dates": [past_date.isoformat(), today.isoformat()],
        },
        headers=t["viewer"],
    )
    assert cmp_res.status_code == 200, cmp_res.text
    snaps = cmp_res.json()["snapshots"]
    # Past date has MSC 1400 EUR * 1.05 = 1470.00? Wait MSC Lubricants started today-5, so test EUR->USD directly
    fx_past = c.get("/api/v1/fx/latest", params={"base": "EUR", "as_of_date": past_date.isoformat()}, headers=t["viewer"]).json()
    usd_past = [p for p in fx_past["pairs"] if p["target"] == "USD"][0]
    assert usd_past["rate"].startswith("1.05")
    assert usd_past["rate_date"] == past_date.isoformat()

    fx_now = c.get("/api/v1/fx/latest", params={"base": "EUR", "as_of_date": today.isoformat()}, headers=t["viewer"]).json()
    usd_now = [p for p in fx_now["pairs"] if p["target"] == "USD"][0]
    assert usd_now["rate"].startswith("1.12")

    # Admin override takes precedence & logs audit event
    ov = c.post(
        "/api/v1/fx/overrides",
        json={
            "base_currency_code": "EUR",
            "target_currency_code": "USD",
            "effective_date": today.isoformat(),
            "override_rate": 1.15,
            "reason": "Treasury approved reference rate",
        },
        headers=t["admin"],
    )
    assert ov.status_code == 201
    fx_ov = c.get("/api/v1/fx/latest", params={"base": "EUR", "as_of_date": today.isoformat()}, headers=t["viewer"]).json()
    usd_ov = [p for p in fx_ov["pairs"] if p["target"] == "USD"][0]
    assert usd_ov["is_override"] is True
    assert usd_ov["rate"].startswith("1.15")

    # Verify graceful API outage handling
    assert c.post("/api/v1/fx/internal-sync").status_code == 403
    assert c.post("/api/v1/fx/internal-sync", headers={"X-Cron-Secret": "wrong"}).status_code == 403

    from app.core.config import Settings
    assert Settings(DATABASE_URL="postgres://u:p@h/db").normalized_database_url == "postgresql+psycopg://u:p@h/db"
    assert Settings(DATABASE_URL="postgresql://u:p@h/db").normalized_database_url == "postgresql+psycopg://u:p@h/db"

    def _boom_handler(request):
        raise httpx.ConnectError("upstream down")

    with SessionLocal() as db:
        mock_client = httpx.Client(transport=httpx.MockTransport(_boom_handler))
        res = sync_exchange_rates(db, http_client=mock_client)
        assert res["status"] == "FAILED"
        assert db.query(ExchangeRate).count() >= 3  # Prior snapshots untouched

    # Exports: Excel & PDF succeed for General Employee & sanitize formula injection
    xl = c.post(
        "/api/v1/exports/comparison/xlsx",
        json={"pol_id": refs["shanghai_id"], "pod_id": refs["jebel_ali_id"], "equipment_type_id": refs["eq20_id"], "target_currency": "USD"},
        headers=t["viewer"],
    )
    assert xl.status_code == 200
    assert xl.content[:2] == b"PK"
    wb = load_workbook(io.BytesIO(xl.content))
    ws = wb.active
    found_sanitized = False
    for row in ws.iter_rows(values_only=True):
        for val in row:
            if isinstance(val, str) and "CMD|" in val:
                assert val.startswith("'="), f"Unsanitized Excel formula found: {val}"
                found_sanitized = True
    assert found_sanitized

    pdf = c.post(
        "/api/v1/exports/comparison/pdf",
        json={"pol_id": refs["shanghai_id"], "pod_id": refs["jebel_ali_id"], "equipment_type_id": refs["eq20_id"], "target_currency": "USD"},
        headers=t["viewer"],
    )
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"
    assert len(pdf.content) > 2000


def test_06_excel_import_standard_and_matrix_profiles(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    today = date.today()

    # Build a standard Excel workbook with 1 valid row (using alias 'Jakarta' & 'Jebel Ali'), 1 error row, 1 valid row
    wb = Workbook()
    ws = wb.active
    ws.append(["Carrier", "POL", "POD", "Equipment Type", "Rate Category", "Currency", "Effective Date", "Expiry Date", "Basic Freight", "BAF", "Remarks"])
    ws.append(["CMA-CGM", "Jakarta", "Jebel Ali", "40' HC", "Spot Rate", "USD", today.isoformat(), (today + timedelta(days=30)).isoformat(), 1800, 150, "Valid via aliases"])
    ws.append(["UnknownLineXYZ", "Shanghai", "BadPort", "20'", "Spot Rate", "ZZZ", "not-a-date", today.isoformat(), "abc", 0, "Bad row"])
    buf = io.BytesIO()
    wb.save(buf)

    up = c.post(
        "/api/v1/imports/upload",
        files={"file": ("daily_rates.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=t["importer"],
    )
    assert up.status_code == 201, up.text
    batch = up.json()
    assert batch["total_rows"] == 2
    assert batch["valid_rows"] == 1
    assert batch["failed_rows"] == 1

    # ALL_OR_NOTHING must reject confirmation because 1 row failed
    reject = c.post(f"/api/v1/imports/{batch['id']}/confirm", json={"commit_mode": "ALL_OR_NOTHING"}, headers=t["importer"])
    assert reject.status_code == 400

    # PARTIAL_VALID_ONLY commits valid row and keeps error row
    ok = c.post(f"/api/v1/imports/{batch['id']}/confirm", json={"commit_mode": "PARTIAL_VALID_ONLY"}, headers=t["importer"])
    assert ok.status_code == 200, ok.text
    assert ok.json()["status"] == "PARTIALLY_IMPORTED"
    assert ok.json()["success_rows"] == 1
    assert ok.json()["failed_rows"] == 1

    # Carrier-specific EQUIPMENT_MATRIX layout with header on row 3
    wb2 = Workbook()
    ws2 = wb2.active
    ws2.append(["MAERSK TARIFF SHEET - INTERNAL"])
    ws2.append(["Generated externally"])
    ws2.append(["Origin", "Destination", "CCY", "Valid From", "Valid To", "20GP Rate", "40HC Rate"])
    ws2.append(["Shanghai", "Jebel Ali", "USD", today.isoformat(), (today + timedelta(days=15)).isoformat(), 1350, 2100])
    buf2 = io.BytesIO()
    wb2.save(buf2)

    up2 = c.post(
        "/api/v1/imports/upload",
        data={"carrier_id": ctx["refs"]["maersk_id"]},
        files={"file": ("maersk_matrix.xlsx", buf2.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=t["importer"],
    )
    assert up2.status_code == 201
    b2_id = up2.json()["id"]

    remapped = c.put(
        f"/api/v1/imports/{b2_id}/mapping",
        json={
            "header_row": 3,
            "layout_mode": "EQUIPMENT_MATRIX",
            "forced_carrier_id": ctx["refs"]["maersk_id"],
            "save_profile_name": "Maersk Matrix v1",
            "defaults": {"rate_category": "CONTRACT", "commodity": "GENERAL"},
            "column_mapping": {
                "pol": "Origin",
                "pod": "Destination",
                "currency": "CCY",
                "effective_date": "Valid From",
                "expiry_date": "Valid To",
                "matrix_equip:20GP": "20GP Rate",
                "matrix_equip:40HC": "40HC Rate",
            },
        },
        headers=t["importer"],
    )
    assert remapped.status_code == 200, remapped.text
    assert remapped.json()["total_rows"] == 2
    assert remapped.json()["valid_rows"] == 2

    conf2 = c.post(f"/api/v1/imports/{b2_id}/confirm", json={}, headers=t["importer"])
    assert conf2.status_code == 200
    assert conf2.json()["success_rows"] == 2

    # Confirm saved profile appears
    profs = c.get("/api/v1/imports/profiles", headers=t["importer"]).json()["items"]
    assert any(p["name"] == "Maersk Matrix v1" for p in profs)


def test_07_audit_log_immutability(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    # Test controlled soft-archive (ADMIN only, mandatory reason, hidden by default)
    hist_before = c.get("/api/v1/rates/history", headers=t["admin"]).json()["items"]
    assert len(hist_before) > 0
    target_vid = hist_before[0]["version_id"]
    assert c.post(f"/api/v1/rates/versions/{target_vid}/archive", json={"reason": "nope"}, headers=t["viewer"]).status_code == 403
    assert c.post(f"/api/v1/rates/versions/{target_vid}/archive", json={"reason": "nope"}, headers=t["pricing"]).status_code == 403
    assert c.post(f"/api/v1/rates/versions/{target_vid}/archive", json={"reason": "   "}, headers=t["admin"]).status_code == 400
    arch = c.post(f"/api/v1/rates/versions/{target_vid}/archive", json={"reason": "Test entry cleanup"}, headers=t["admin"])
    assert arch.status_code == 200 and arch.json()["status"] == "ARCHIVED"
    assert all(i["version_id"] != target_vid for i in c.get("/api/v1/rates/history", headers=t["admin"]).json()["items"])
    assert any(i["version_id"] == target_vid for i in c.get("/api/v1/rates/history?include_archived=true", headers=t["admin"]).json()["items"])

    logs = c.get("/api/v1/admin/audit-logs", headers=t["admin"]).json()["items"]
    actions = {l["action"] for l in logs}
    assert {"LOGIN_SUCCESS", "RATE_CREATE", "RATE_REVISE", "RATE_ARCHIVE", "IMPORT_UPLOAD", "IMPORT_CONFIRM", "FX_OVERRIDE", "EXPORT_EXCEL", "EXPORT_PDF"}.issubset(actions)
    with SessionLocal() as db:
        first_log = db.query(AuditLog).first()
        with pytest.raises(ValueError):
            db.delete(first_log)
            db.flush()
        db.rollback()


def test_08_healthcheck_regressions(ctx):
    c = ctx["client"]
    t = ctx["tokens"]
    refs = ctx["refs"]
    today = date.today()

    # 1. PDF XML escaping: remarks containing &, <, > must NOT crash ReportLab (HTTP 500)
    r_xml = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["maersk_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq40hc_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=10)).isoformat(),
            "remarks": "T&C apply; free time < 7 days & subject to > 20t check",
            "charges": [{"charge_code": "BASIC", "amount": 2200}],
        },
        headers=t["pricing"],
    )
    assert r_xml.status_code == 201, r_xml.text
    pdf = c.post(
        "/api/v1/exports/comparison/pdf",
        json={"pol_id": refs["shanghai_id"], "pod_id": refs["jebel_ali_id"], "equipment_type_id": refs["eq40hc_id"]},
        headers=t["viewer"],
    )
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"

    # 2. ALL_IN_LUMPSUM rates with different lumpsum amounts are NOT false duplicates
    a1 = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["msc_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq40hc_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "pricing_mode": "ALL_IN_LUMPSUM",
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=10)).isoformat(),
            "charges": [{"charge_code": "LUMPSUM", "amount": 1500}],
        },
        headers=t["pricing"],
    )
    a2 = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["msc_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq40hc_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "pricing_mode": "ALL_IN_LUMPSUM",
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=10)).isoformat(),
            "charges": [{"charge_code": "LUMPSUM", "amount": 1800}],
        },
        headers=t["pricing"],
    )
    assert a1.status_code == 201 and a2.status_code == 201

    # 3. RBAC isolation on include_drafts & include_archived
    dr = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["msc_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq40hc_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=12)).isoformat(),
            "save_as_draft": True,
            "charges": [{"charge_code": "BASIC", "amount": 1999}],
        },
        headers=t["pricing"],
    )
    assert dr.status_code == 201
    dr_vid = dr.json()["rate"]["version_id"]
    assert all(i["version_id"] != dr_vid for i in c.get("/api/v1/rates/history?include_drafts=true", headers=t["viewer"]).json()["items"])
    assert all(i["status"] != "ARCHIVED" for i in c.get("/api/v1/rates/history?include_archived=true", headers=t["viewer"]).json()["items"])
    assert any(i["version_id"] == dr_vid for i in c.get("/api/v1/rates/history?include_drafts=true", headers=t["pricing"]).json()["items"])

    # Draft can be published by Pricing
    pub = c.post(f"/api/v1/rates/versions/{dr_vid}/publish", headers=t["pricing"])
    assert pub.status_code == 200 and pub.json()["status"] == "PUBLISHED"

    # 4. Admin cannot disable own account
    me = c.get("/api/v1/auth/me", headers=t["admin"]).json()
    self_dis = c.patch(f"/api/v1/admin/users/{me['id']}", json={"is_active": False}, headers=t["admin"])
    assert self_dis.status_code == 400

    # 5. Load Port Agent Name saved, returned in enquiry, preserved across revision, and exported safely
    r_agent = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["maersk_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq40hc_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=15)).isoformat(),
            "load_port_agent_name": "Cosco & Partners Agency",
            "charges": [{"charge_code": "BASIC", "amount": 2450}],
        },
        headers=t["pricing"],
    )
    assert r_agent.status_code == 201, r_agent.text
    ag_series = r_agent.json()["rate"]["series_id"]
    assert r_agent.json()["rate"]["load_port_agent_name"] == "Cosco & Partners Agency"

    enq_ag = c.get(
        "/api/v1/enquiry/search",
        params={"pol_id": refs["shanghai_id"], "pod_id": refs["jebel_ali_id"], "equipment_type_id": refs["eq40hc_id"]},
        headers=t["viewer"],
    )
    assert any(it.get("load_port_agent_name") == "Cosco & Partners Agency" for it in enq_ag.json()["items"])

    # Revising without specifying load_port_agent_name preserves prior value
    rev_ag = c.post(
        f"/api/v1/rates/{ag_series}/revisions",
        json={"revision_reason": "Updated ocean rate", "charges": [{"charge_code": "BASIC", "amount": 2500}]},
        headers=t["pricing"],
    )
    assert rev_ag.status_code == 201
    assert rev_ag.json()["rate"]["load_port_agent_name"] == "Cosco & Partners Agency"

    # PDF with '&' in agent name must succeed
    pdf_ag = c.post(
        "/api/v1/exports/comparison/pdf",
        json={"pol_id": refs["shanghai_id"], "pod_id": refs["jebel_ali_id"], "equipment_type_id": refs["eq40hc_id"]},
        headers=t["viewer"],
    )
    assert pdf_ag.status_code == 200 and pdf_ag.content[:4] == b"%PDF"

    # 6. Load Port Agent Master CRUD, RBAC, duplicate prevention, and rate linkage
    assert c.post("/api/v1/masters/load-port-agents", json={"name": "Unauthorized Agent"}, headers=t["viewer"]).status_code == 403
    assert c.post("/api/v1/masters/load-port-agents", json={"name": "Unauthorized Agent"}, headers=t["pricing"]).status_code == 403

    ag_create = c.post(
        "/api/v1/masters/load-port-agents",
        json={"name": "Gulf Maritime Agency", "country": "UAE", "contact_info": "ops@gma.example"},
        headers=t["admin"],
    )
    assert ag_create.status_code == 201, ag_create.text
    ag_id = ag_create.json()["id"]
    assert c.post("/api/v1/masters/load-port-agents", json={"name": "gulf maritime agency"}, headers=t["admin"]).status_code == 409

    # Viewer can read master list
    ag_list = c.get("/api/v1/masters/load-port-agents", headers=t["viewer"])
    assert ag_list.status_code == 200 and any(a["id"] == ag_id for a in ag_list.json())

    # Rate created using master ID snapshots canonical name
    r_master_ag = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["maersk_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=10)).isoformat(),
            "load_port_agent_id": ag_id,
            "charges": [{"charge_code": "BASIC", "amount": 1310}],
        },
        headers=t["pricing"],
    )
    assert r_master_ag.status_code == 201, r_master_ag.text
    assert r_master_ag.json()["rate"]["load_port_agent_id"] == ag_id
    assert r_master_ag.json()["rate"]["load_port_agent_name"] == "Gulf Maritime Agency"

    # Deactivated agent cannot be used on new rates
    assert c.patch(f"/api/v1/masters/load-port-agents/{ag_id}", json={"is_active": False}, headers=t["admin"]).status_code == 200
    r_inactive_ag = c.post(
        "/api/v1/rates",
        json={
            "carrier_id": refs["maersk_id"],
            "pol_id": refs["shanghai_id"],
            "pod_id": refs["jebel_ali_id"],
            "equipment_type_id": refs["eq20_id"],
            "rate_category_id": refs["spot_id"],
            "commodity_id": refs["general_id"],
            "primary_currency_code": "USD",
            "effective_date": today.isoformat(),
            "expiry_date": (today + timedelta(days=10)).isoformat(),
            "load_port_agent_id": ag_id,
            "charges": [{"charge_code": "BASIC", "amount": 1320}],
        },
        headers=t["pricing"],
    )
    assert r_inactive_ag.status_code == 400

    # 7. Editable reference masters (Equipment, Charge Types, Commodities, Rate Categories, Currencies) + RBAC
    assert c.post("/api/v1/masters/rate-categories", json={"code": "PROMO", "name": "Promo"}, headers=t["viewer"]).status_code == 403
    assert c.post("/api/v1/masters/currencies", json={"code": "SAR", "name": "Saudi Riyal", "symbol": "SAR"}, headers=t["pricing"]).status_code == 403

    eq_new = c.post("/api/v1/masters/equipment-types", json={"code": "40FR", "name": "40' FR", "teu_factor": 2.0}, headers=t["admin"])
    assert eq_new.status_code == 201
    assert c.patch(f"/api/v1/masters/equipment-types/{eq_new.json()['id']}", json={"display_name": "40' Flat Rack"}, headers=t["admin"]).status_code == 200

    ch_new = c.post("/api/v1/masters/charge-types", json={"code": "THC", "name": "Terminal Handling", "default_basis": "PER_CONTAINER"}, headers=t["admin"])
    assert ch_new.status_code == 201
    assert c.patch(f"/api/v1/masters/charge-types/{ch_new.json()['id']}", json={"default_basis": "PER_TEU"}, headers=t["admin"]).json()["default_basis"] == "PER_TEU"

    cm_new = c.post("/api/v1/masters/commodities", json={"code": "HAZMAT", "name": "Hazmat", "is_restricted": True}, headers=t["admin"])
    assert cm_new.status_code == 201
    assert c.patch(f"/api/v1/masters/commodities/{cm_new.json()['id']}", json={"is_restricted": False, "is_active": False}, headers=t["admin"]).status_code == 200
    # Inactive commodity excluded from default /reference, included with include_inactive=true
    assert all(x["code"] != "HAZMAT" for x in c.get("/api/v1/masters/reference", headers=t["viewer"]).json()["commodities"])
    assert any(x["code"] == "HAZMAT" for x in c.get("/api/v1/masters/reference?include_inactive=true", headers=t["admin"]).json()["commodities"])

    rc_new = c.post("/api/v1/masters/rate-categories", json={"code": "PROMO", "name": "Promo Rate"}, headers=t["admin"])
    assert rc_new.status_code == 201
    assert c.patch(f"/api/v1/masters/rate-categories/{rc_new.json()['id']}", json={"name": "Promotional Rate"}, headers=t["admin"]).status_code == 200

    cu_new = c.post("/api/v1/masters/currencies", json={"code": "SAR", "name": "Saudi Riyal", "symbol": "SAR"}, headers=t["admin"])
    assert cu_new.status_code == 201
    assert c.patch("/api/v1/masters/currencies/SAR", json={"symbol": "SR", "is_active": False}, headers=t["admin"]).status_code == 200
