import hashlib
import io
import os
import re
import uuid
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import utc_now
from app.core.security import sanitize_excel_text
from app.models import (
    Carrier,
    CarrierAlias,
    ChargeType,
    Commodity,
    Currency,
    EquipmentType,
    ImportBatch,
    ImportProfile,
    ImportRow,
    Port,
    PortAlias,
    RateCategory,
    User,
)
from app.services.audit import log_event
from app.services.master_data_seed import STANDARD_IMPORT_COLUMNS, normalize_key
from app.services.rate_service import create_rate, find_exact_duplicate
from app.services.settings_service import get_setting
from app.services.storage import read_upload, save_upload

STANDARD_TEMPLATE_HEADERS = [
    "Carrier",
    "POL",
    "POL Country",
    "POD",
    "POD Country",
    "Equipment Type",
    "Rate Category",
    "Currency",
    "Commodity",
    "Effective Date",
    "Expiry Date",
    "Pricing Mode",
    "Basic Freight",
    "BAF",
    "CAF",
    "WRS",
    "PSS",
    "GRI",
    "LSS",
    "EBS",
    "Lumpsum",
    "Free Time",
    "Demurrage Days",
    "Detention Days",
    "Container Weight",
    "Weight Unit",
    "Load Port Agent",
    "Remarks",
]


def build_standard_template_xlsx(db: Session) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Freight Rates"

    header_fill = PatternFill(start_color="132958", end_color="132958", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)
    for idx, col in enumerate(STANDARD_TEMPLATE_HEADERS, start=1):
        cell = ws.cell(row=1, column=idx, value=col)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(idx)].width = max(14, len(col) + 4)
    ws.row_dimensions[1].height = 24
    ws.freeze_panes = "A2"

    # Instructions & Valid Reference Values sheet (NOT dummy business data)
    ref = wb.create_sheet("Reference Lists")
    ref.cell(row=1, column=1, value="Equipment Types").font = Font(bold=True)
    for i, e in enumerate(db.query(EquipmentType).filter(EquipmentType.is_active.is_(True)).order_by(EquipmentType.sort_order).all(), start=2):
        ref.cell(row=i, column=1, value=e.display_name)
    ref.cell(row=1, column=2, value="Rate Categories").font = Font(bold=True)
    for i, rc in enumerate(db.query(RateCategory).filter(RateCategory.is_active.is_(True)).all(), start=2):
        ref.cell(row=i, column=2, value=rc.name)
    ref.cell(row=1, column=3, value="Currencies").font = Font(bold=True)
    for i, c in enumerate(db.query(Currency).filter(Currency.is_active.is_(True)).all(), start=2):
        ref.cell(row=i, column=3, value=c.code)
    ref.cell(row=1, column=4, value="Commodities").font = Font(bold=True)
    for i, cm in enumerate(db.query(Commodity).filter(Commodity.is_active.is_(True)).all(), start=2):
        ref.cell(row=i, column=4, value=cm.name)
    ref.cell(row=1, column=5, value="Pricing Modes").font = Font(bold=True)
    for i, pm in enumerate(["ITEMIZED", "ALL_IN_LUMPSUM", "ITEMIZED_PLUS_LUMPSUM"], start=2):
        ref.cell(row=i, column=5, value=pm)
    ref.cell(row=1, column=6, value="Carriers").font = Font(bold=True)
    for i, cr in enumerate(db.query(Carrier).filter(Carrier.is_active.is_(True)).order_by(Carrier.name).all(), start=2):
        ref.cell(row=i, column=6, value=cr.name)
    ref.cell(row=1, column=7, value="Ports (POL/POD)").font = Font(bold=True)
    ref.cell(row=1, column=8, value="Country").font = Font(bold=True)
    for i, pt in enumerate(db.query(Port).filter(Port.is_active.is_(True)).order_by(Port.name).all(), start=2):
        ref.cell(row=i, column=7, value=pt.name)
        ref.cell(row=i, column=8, value=pt.country)

    for col_i in range(1, 9):
        ref.column_dimensions[get_column_letter(col_i)].width = 24

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _norm_header(h: Any) -> str:
    if h is None:
        return ""
    return re.sub(r"\s+", " ", str(h).strip().lower())


def _parse_date_val(raw: Any, date_formats: List[str]) -> Optional[date]:
    if raw is None or str(raw).strip() == "":
        return None
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    s = str(raw).strip()
    # Try ISO first
    try:
        return date.fromisoformat(s[:10])
    except ValueError:
        pass
    for fmt in date_formats or ["%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%m/%d/%Y", "%d %b %Y"]:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _parse_decimal_val(raw: Any) -> Tuple[Optional[Decimal], bool]:
    """Returns (decimal_value_or_None, is_valid). Blank cell returns (None, True)."""
    if raw is None or str(raw).strip() == "":
        return None, True
    if isinstance(raw, (int, float, Decimal)):
        try:
            d = Decimal(str(raw))
            if not d.is_finite() or d < 0:
                return None, False
            return d, True
        except InvalidOperation:
            return None, False
    s = str(raw).strip().replace(",", "")
    s = re.sub(r"^(USD|AED|EUR|INR|\$|€|₹)\s*", "", s, flags=re.IGNORECASE).strip()
    if s.lower() in ("n/a", "na", "-", "nil", "none", "tba"):
        return None, True
    if s.lower() in ("incl", "included", "0", "0.0", "0.00"):
        return Decimal("0"), True
    try:
        d = Decimal(s)
        if not d.is_finite() or d < 0:
            return None, False
        return d, True
    except InvalidOperation:
        return None, False


def _parse_int_val(raw: Any) -> Tuple[Optional[int], bool]:
    if raw is None or str(raw).strip() == "":
        return None, True
    s = str(raw).strip()
    m = re.search(r"(\d+)", s)
    if not m:
        return None, False
    try:
        val = int(m.group(1))
        return (val, True) if val >= 0 else (None, False)
    except ValueError:
        return None, False


class _MasterLookup:
    def __init__(self, db: Session):
        self.carriers_by_norm: Dict[str, Carrier] = {}
        for c in db.query(Carrier).filter(Carrier.is_active.is_(True)).all():
            self.carriers_by_norm[c.normalized_name] = c
            if c.scac_code:
                self.carriers_by_norm[normalize_key(c.scac_code)] = c
        for al in db.query(CarrierAlias).all():
            c = db.query(Carrier).filter(Carrier.id == al.carrier_id, Carrier.is_active.is_(True)).first()
            if c:
                self.carriers_by_norm[al.normalized_alias] = c

        self.ports_by_name_country: Dict[Tuple[str, str], Port] = {}
        self.ports_by_name: Dict[str, List[Port]] = {}
        self.ports_by_unlocode: Dict[str, Port] = {}
        for p in db.query(Port).filter(Port.is_active.is_(True)).all():
            nn = normalize_key(p.name)
            nc = normalize_key(p.country)
            self.ports_by_name_country[(nn, nc)] = p
            self.ports_by_name.setdefault(nn, []).append(p)
            if p.unlocode:
                self.ports_by_unlocode[p.unlocode.upper()] = p
        for al in db.query(PortAlias).all():
            p = db.query(Port).filter(Port.id == al.port_id, Port.is_active.is_(True)).first()
            if p:
                na = al.normalized_alias
                ch = normalize_key(al.country_hint) if al.country_hint else ""
                if ch:
                    self.ports_by_name_country[(na, ch)] = p
                self.ports_by_name.setdefault(na, []).append(p)

        self.equip_by_norm: Dict[str, EquipmentType] = {}
        for e in db.query(EquipmentType).filter(EquipmentType.is_active.is_(True)).all():
            self.equip_by_norm[normalize_key(e.code)] = e
            self.equip_by_norm[normalize_key(e.display_name)] = e
            # Common shorthand aliases
            short = e.display_name.lower().replace("'", "").replace(" ", "")
            self.equip_by_norm[short] = e
        # Common Excel shorthand mappings
        for k, code in [("20", "20GP"), ("20dc", "20GP"), ("20ft", "20GP"), ("40", "40GP"), ("40dc", "40GP"), ("40ft", "40GP"), ("40hq", "40HC"), ("40hc", "40HC"), ("45hq", "45HC"), ("20rf", "20RF"), ("40rf", "40RF")]:
            if code.lower() in self.equip_by_norm:
                self.equip_by_norm[k] = self.equip_by_norm[code.lower()]

        self.categories_by_norm: Dict[str, RateCategory] = {}
        for rc in db.query(RateCategory).filter(RateCategory.is_active.is_(True)).all():
            self.categories_by_norm[normalize_key(rc.code)] = rc
            self.categories_by_norm[normalize_key(rc.name)] = rc
            self.categories_by_norm[normalize_key(rc.name.replace(" Rate", ""))] = rc

        self.commodities_by_norm: Dict[str, Commodity] = {}
        for cm in db.query(Commodity).filter(Commodity.is_active.is_(True)).all():
            self.commodities_by_norm[normalize_key(cm.code)] = cm
            self.commodities_by_norm[normalize_key(cm.name)] = cm
        if "general" in self.commodities_by_norm:
            self.commodities_by_norm["fak"] = self.commodities_by_norm["general"]
            self.commodities_by_norm["general cargo"] = self.commodities_by_norm["general"]

        self.currencies = {c.code.upper() for c in db.query(Currency).filter(Currency.is_active.is_(True)).all()}
        self.charge_types = {ct.code.upper(): ct for ct in db.query(ChargeType).filter(ChargeType.is_active.is_(True)).all()}

    def resolve_carrier(self, raw: Any) -> Optional[Carrier]:
        if raw is None or str(raw).strip() == "":
            return None
        return self.carriers_by_norm.get(normalize_key(str(raw)))

    def resolve_port(self, raw: Any, country_hint: Any = None) -> Optional[Port]:
        if raw is None or str(raw).strip() == "":
            return None
        s = str(raw).strip()
        if s.upper() in self.ports_by_unlocode:
            return self.ports_by_unlocode[s.upper()]
        nn = normalize_key(s)
        nc = normalize_key(str(country_hint)) if country_hint else ""
        if nc and (nn, nc) in self.ports_by_name_country:
            return self.ports_by_name_country[(nn, nc)]
        matches = self.ports_by_name.get(nn, [])
        if len(matches) == 1:
            return matches[0]
        if matches and nc:
            for m in matches:
                if normalize_key(m.country) == nc:
                    return m
        return matches[0] if matches else None

    def resolve_equipment(self, raw: Any) -> Optional[EquipmentType]:
        if raw is None or str(raw).strip() == "":
            return None
        s = str(raw).strip()
        return self.equip_by_norm.get(normalize_key(s)) or self.equip_by_norm.get(s.lower().replace("'", "").replace(" ", ""))

    def resolve_category(self, raw: Any, default_code: str = "SPOT") -> Optional[RateCategory]:
        if raw is None or str(raw).strip() == "":
            return self.categories_by_norm.get(normalize_key(default_code))
        return self.categories_by_norm.get(normalize_key(str(raw)))

    def resolve_commodity(self, raw: Any, default_code: str = "GENERAL") -> Optional[Commodity]:
        if raw is None or str(raw).strip() == "":
            return self.commodities_by_norm.get(normalize_key(default_code))
        return self.commodities_by_norm.get(normalize_key(str(raw)))


def _detect_header_row_and_profile(db: Session, wb: Workbook) -> Tuple[Any, int, List[str], Optional[ImportProfile], Dict[str, Any]]:
    ws = wb.active
    profiles = db.query(ImportProfile).filter(ImportProfile.is_active.is_(True)).all()

    # Scan first 10 rows to find header row with most keyword hits
    best_row_idx = 1
    best_hits = -1
    best_headers: List[str] = []
    all_keywords = set()
    for aliases in STANDARD_IMPORT_COLUMNS.values():
        all_keywords.update(aliases)

    for r_idx in range(1, min(11, ws.max_row + 1)):
        vals = [ws.cell(row=r_idx, column=c_idx).value for c_idx in range(1, ws.max_column + 1)]
        headers = [str(v).strip() if v is not None else "" for v in vals]
        normed = [_norm_header(v) for v in headers if v]
        hits = sum(1 for h in normed if h in all_keywords)
        if hits > best_hits:
            best_hits = hits
            best_row_idx = r_idx
            best_headers = headers

    # Score profiles against detected headers
    best_profile: Optional[ImportProfile] = None
    best_score = 0
    header_set = {_norm_header(h) for h in best_headers if h}
    for prof in profiles:
        sigs = [_norm_header(k) for k in (prof.header_detection or {}).get("signature_keywords", [])]
        score = sum(1 for s in sigs if s in header_set)
        if prof.profile_kind == "CARRIER_SPECIFIC" and score > best_score:
            best_score = score
            best_profile = prof
        elif prof.profile_kind == "STANDARD" and best_profile is None and score >= 2:
            best_profile = prof
            best_score = score

    # Build active mapping dict: target_field -> source_header
    mapping_spec = (best_profile.column_mappings if best_profile else STANDARD_IMPORT_COLUMNS) or STANDARD_IMPORT_COLUMNS
    active_map: Dict[str, Any] = {}
    for target, candidates in mapping_spec.items():
        if isinstance(candidates, str):
            active_map[target] = candidates
        elif isinstance(candidates, list):
            cand_norm = {_norm_header(c) for c in candidates}
            for h in best_headers:
                if h and _norm_header(h) in cand_norm:
                    active_map[target] = h
                    break
    return ws, best_row_idx, best_headers, best_profile, active_map


def _validate_and_stage_rows(
    db: Session,
    batch: ImportBatch,
    ws,
    header_row_idx: int,
    headers: List[str],
    mapping: Dict[str, Any],
    layout_mode: str,
    defaults: Dict[str, Any],
    date_formats: List[str],
    forced_carrier_id: Optional[str] = None,
) -> Dict[str, int]:
    # Clear prior staged rows if re-validating after remapping
    db.query(ImportRow).filter(ImportRow.batch_id == batch.id).delete()
    db.flush()

    lookup = _MasterLookup(db)
    header_to_idx: Dict[str, int] = {}
    for idx, h in enumerate(headers):
        if h:
            header_to_idx[_norm_header(h)] = idx

    def _cell(row_vals: Tuple[Any, ...], target: str) -> Any:
        src = mapping.get(target)
        if not src:
            return None
        col_idx = header_to_idx.get(_norm_header(src))
        if col_idx is None or col_idx >= len(row_vals):
            return None
        return row_vals[col_idx]

    forced_carrier = db.query(Carrier).filter(Carrier.id == forced_carrier_id).first() if forced_carrier_id else None
    detected_carrier_ids = set()

    total_rows = 0
    valid_rows = 0
    duplicate_rows = 0
    error_rows = 0

    # Matrix equipment columns: mapping entries like "matrix_equip:20GP": "20' Rate"
    matrix_cols = {k.split(":", 1)[1]: v for k, v in mapping.items() if k.startswith("matrix_equip:") and v}

    for r_idx in range(header_row_idx + 1, ws.max_row + 1):
        row_vals = tuple(ws.cell(row=r_idx, column=c_idx).value for c_idx in range(1, ws.max_column + 1))
        if all(v is None or str(v).strip() == "" for v in row_vals):
            continue

        raw_dict = {headers[i] or f"col_{i+1}": (v.isoformat() if isinstance(v, (date, datetime)) else v) for i, v in enumerate(row_vals)}

        # Expand 1 row -> 1 entry (FLAT_ROW) or N entries (EQUIPMENT_MATRIX)
        expanded: List[Tuple[Optional[str], Optional[Any]]] = []
        if layout_mode == "EQUIPMENT_MATRIX" and matrix_cols:
            for eq_code, src_header in matrix_cols.items():
                col_idx = header_to_idx.get(_norm_header(src_header))
                val = row_vals[col_idx] if col_idx is not None and col_idx < len(row_vals) else None
                if val is not None and str(val).strip() != "":
                    expanded.append((eq_code, val))
        else:
            expanded.append((None, None))

        for eq_override, matrix_basic_raw in expanded:
            total_rows += 1
            errors: List[Dict[str, str]] = []

            carrier_raw = _cell(row_vals, "carrier")
            carrier = forced_carrier or lookup.resolve_carrier(carrier_raw)
            if not carrier:
                errors.append({"field": "carrier", "code": "INVALID_CARRIER", "message": f"Missing or unknown carrier: {carrier_raw!r}"})
            else:
                detected_carrier_ids.add(carrier.id)

            pol_raw = _cell(row_vals, "pol")
            pol_country_raw = _cell(row_vals, "pol_country")
            pol = lookup.resolve_port(pol_raw, pol_country_raw)
            if not pol:
                errors.append({"field": "pol", "code": "INVALID_POL", "message": f"Missing or unknown POL: {pol_raw!r}"})

            pod_raw = _cell(row_vals, "pod")
            pod_country_raw = _cell(row_vals, "pod_country")
            pod = lookup.resolve_port(pod_raw, pod_country_raw)
            if not pod:
                errors.append({"field": "pod", "code": "INVALID_POD", "message": f"Missing or unknown POD: {pod_raw!r}"})
            elif pol and pol.id == pod.id:
                errors.append({"field": "pod", "code": "SAME_POL_POD", "message": "POL and POD cannot be the same port"})

            eq_raw = eq_override or _cell(row_vals, "equipment")
            equip = lookup.resolve_equipment(eq_raw)
            if not equip:
                errors.append({"field": "equipment", "code": "INVALID_EQUIPMENT", "message": f"Missing or unknown equipment type: {eq_raw!r}"})

            cat_raw = _cell(row_vals, "rate_category")
            cat = lookup.resolve_category(cat_raw, str(defaults.get("rate_category") or "SPOT"))
            if not cat:
                errors.append({"field": "rate_category", "code": "INVALID_CATEGORY", "message": f"Unknown rate category: {cat_raw!r}"})

            comm_raw = _cell(row_vals, "commodity")
            comm = lookup.resolve_commodity(comm_raw, str(defaults.get("commodity") or "GENERAL"))
            if not comm:
                errors.append({"field": "commodity", "code": "INVALID_COMMODITY", "message": f"Unknown commodity: {comm_raw!r}"})

            ccy_raw = _cell(row_vals, "currency") or defaults.get("currency")
            ccy_code = str(ccy_raw).strip().upper() if ccy_raw else ""
            if ccy_code not in lookup.currencies:
                errors.append({"field": "currency", "code": "INVALID_CURRENCY", "message": f"Missing or unsupported currency: {ccy_raw!r}"})

            eff_raw = _cell(row_vals, "effective_date") or defaults.get("effective_date")
            exp_raw = _cell(row_vals, "expiry_date") or defaults.get("expiry_date")
            eff_date = _parse_date_val(eff_raw, date_formats)
            exp_date = _parse_date_val(exp_raw, date_formats)
            if not eff_date:
                errors.append({"field": "effective_date", "code": "INVALID_DATE", "message": f"Missing or invalid effective date: {eff_raw!r}"})
            if not exp_date:
                errors.append({"field": "expiry_date", "code": "INVALID_DATE", "message": f"Missing or invalid expiry date: {exp_raw!r}"})
            if eff_date and exp_date and exp_date < eff_date:
                errors.append({"field": "expiry_date", "code": "DATE_ORDER", "message": "Expiry date precedes effective date"})

            # Charges
            charges_out: List[Dict[str, Any]] = []
            basic_amount: Optional[Decimal] = None
            lumpsum_amount: Optional[Decimal] = None
            for ct_code in ["BASIC", "BAF", "CAF", "WRS", "PSS", "GRI", "LSS", "EBS", "LUMPSUM"]:
                raw_c = matrix_basic_raw if (ct_code == "BASIC" and matrix_basic_raw is not None) else _cell(row_vals, f"charge:{ct_code}")
                amt, ok = _parse_decimal_val(raw_c)
                if not ok:
                    errors.append({"field": f"charge:{ct_code}", "code": "INVALID_NUMBER", "message": f"Invalid numeric amount for {ct_code}: {raw_c!r}"})
                elif amt is not None:
                    if ct_code == "BASIC":
                        basic_amount = amt
                    elif ct_code == "LUMPSUM":
                        lumpsum_amount = amt
                    charges_out.append({
                        "charge_code": ct_code,
                        "amount": str(amt),
                        "currency_code": ccy_code if ccy_code in lookup.currencies else None,
                        "value_type": "FLAT_AMOUNT",
                        "charge_basis": lookup.charge_types[ct_code].default_basis if ct_code in lookup.charge_types else "UNKNOWN",
                    })

            ft_comb, ok_ft = _parse_int_val(_cell(row_vals, "free_time_combined_days"))
            if not ok_ft:
                errors.append({"field": "free_time_combined_days", "code": "INVALID_NUMBER", "message": "Invalid free time days"})
            ft_dem, ok_dem = _parse_int_val(_cell(row_vals, "free_time_demurrage_days"))
            if not ok_dem:
                errors.append({"field": "free_time_demurrage_days", "code": "INVALID_NUMBER", "message": "Invalid demurrage days"})
            ft_det, ok_det = _parse_int_val(_cell(row_vals, "free_time_detention_days"))
            if not ok_det:
                errors.append({"field": "free_time_detention_days", "code": "INVALID_NUMBER", "message": "Invalid detention days"})
            wt_val, ok_wt = _parse_decimal_val(_cell(row_vals, "container_weight_value"))
            if not ok_wt:
                errors.append({"field": "container_weight_value", "code": "INVALID_NUMBER", "message": "Invalid container weight"})

            pm_raw = str(_cell(row_vals, "pricing_mode") or defaults.get("pricing_mode") or "ITEMIZED").strip().upper()
            if pm_raw not in ("ITEMIZED", "ALL_IN_LUMPSUM", "ITEMIZED_PLUS_LUMPSUM"):
                pm_raw = "ITEMIZED"

            dup_ver = None
            if not errors and carrier and pol and pod and equip and cat and comm and eff_date and exp_date:
                dup_ver = find_exact_duplicate(
                    db,
                    carrier_id=carrier.id,
                    pol_id=pol.id,
                    pod_id=pod.id,
                    equipment_type_id=equip.id,
                    rate_category_id=cat.id,
                    commodity_id=comm.id,
                    primary_currency_code=ccy_code,
                    effective_date=eff_date,
                    expiry_date=exp_date,
                    basic_amount=basic_amount,
                    pricing_mode=pm_raw,
                    lumpsum_amount=lumpsum_amount,
                )

            if errors:
                vstatus = "ERROR"
                error_rows += 1
            elif dup_ver:
                vstatus = "WARNING_DUPLICATE"
                duplicate_rows += 1
            else:
                vstatus = "VALID"
                valid_rows += 1

            norm_payload = {
                "carrier_id": carrier.id if carrier else None,
                "carrier_name": carrier.name if carrier else None,
                "pol_id": pol.id if pol else None,
                "pol_name": pol.name if pol else None,
                "pod_id": pod.id if pod else None,
                "pod_name": pod.name if pod else None,
                "equipment_type_id": equip.id if equip else None,
                "equipment_name": equip.display_name if equip else None,
                "rate_category_id": cat.id if cat else None,
                "commodity_id": comm.id if comm else None,
                "primary_currency_code": ccy_code if ccy_code in lookup.currencies else None,
                "effective_date": eff_date.isoformat() if eff_date else None,
                "expiry_date": exp_date.isoformat() if exp_date else None,
                "pricing_mode": pm_raw,
                "free_time_combined_days": ft_comb,
                "free_time_demurrage_days": ft_dem,
                "free_time_detention_days": ft_det,
                "container_weight_value": str(wt_val) if wt_val is not None else None,
                "container_weight_unit": str(_cell(row_vals, "container_weight_unit") or "").strip() or None,
                "load_port_agent_name": str(_cell(row_vals, "load_port_agent_name") or "").strip() or None,
                "remarks": str(_cell(row_vals, "remarks") or "").strip() or None,
                "charges": charges_out,
            }

            db.add(
                ImportRow(
                    batch_id=batch.id,
                    sheet_name=ws.title,
                    source_row_no=r_idx,
                    raw_payload=raw_dict,
                    normalized_payload=norm_payload,
                    validation_status=vstatus,
                    errors=errors,
                    duplicate_of_version_id=dup_ver.id if dup_ver else None,
                )
            )

    batch.total_rows = total_rows
    batch.valid_rows = valid_rows
    batch.duplicate_rows = duplicate_rows
    batch.failed_rows = error_rows
    batch.status = "VALIDATED" if total_rows > 0 else "FAILED"
    if len(detected_carrier_ids) == 1:
        batch.detected_carrier_id = next(iter(detected_carrier_ids))
    return {"total": total_rows, "valid": valid_rows, "duplicates": duplicate_rows, "errors": error_rows}


def handle_upload(
    db: Session,
    *,
    filename: str,
    file_bytes: bytes,
    actor: User,
    profile_id: Optional[str] = None,
    carrier_id: Optional[str] = None,
) -> ImportBatch:
    settings = get_settings()
    if len(file_bytes) > settings.max_upload_bytes:
        raise HTTPException(status_code=400, detail=f"File exceeds max allowed size ({settings.MAX_UPLOAD_MB} MB)")
    if not filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="Only .xlsx / .xlsm workbooks are supported")

    sha256 = hashlib.sha256(file_bytes).hexdigest()
    obj_key = save_upload(f"{uuid.uuid4().hex}.xlsx", file_bytes)

    try:
        wb = load_workbook(io.BytesIO(file_bytes), data_only=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read Excel file: {exc}")

    ws, header_row_idx, headers, detected_profile, active_map = _detect_header_row_and_profile(db, wb)
    selected_profile = None
    if profile_id:
        selected_profile = db.query(ImportProfile).filter(ImportProfile.id == profile_id).first()
    elif detected_profile:
        selected_profile = detected_profile

    if selected_profile:
        header_row_idx = int((selected_profile.header_detection or {}).get("header_row") or header_row_idx)
        vals = [ws.cell(row=header_row_idx, column=c_idx).value for c_idx in range(1, ws.max_column + 1)]
        headers = [str(v).strip() if v is not None else "" for v in vals]
        mapping_spec = selected_profile.column_mappings or STANDARD_IMPORT_COLUMNS
        active_map = {}
        for target, candidates in mapping_spec.items():
            if isinstance(candidates, str):
                active_map[target] = candidates
            elif isinstance(candidates, list):
                cand_norm = {_norm_header(c) for c in candidates}
                for h in headers:
                    if h and _norm_header(h) in cand_norm:
                        active_map[target] = h
                        break

    commit_mode = str(get_setting(db, "IMPORT_COMMIT_MODE", "PARTIAL_VALID_ONLY"))
    batch = ImportBatch(
        original_filename=os.path.basename(filename)[:255],
        stored_object_key=obj_key,
        file_sha256=sha256,
        file_size_bytes=len(file_bytes),
        uploaded_by=actor.id,
        uploaded_at=utc_now(),
        profile_id=selected_profile.id if selected_profile else None,
        detected_carrier_id=carrier_id or (selected_profile.carrier_id if selected_profile else None),
        commit_mode=commit_mode,
        status="UPLOADED",
        detected_headers=headers,
        applied_mapping=active_map,
    )
    db.add(batch)
    db.flush()

    layout_mode = selected_profile.layout_mode if selected_profile else "FLAT_ROW"
    defaults = (selected_profile.defaults if selected_profile else {"rate_category": "SPOT", "commodity": "GENERAL"}) or {}
    date_formats = (selected_profile.date_formats if selected_profile else []) or []

    _validate_and_stage_rows(
        db, batch, ws, header_row_idx, headers, active_map, layout_mode, defaults, date_formats, forced_carrier_id=carrier_id
    )

    log_event(
        db,
        action="IMPORT_UPLOAD",
        entity_type="import_batches",
        entity_id=batch.id,
        actor_user_id=actor.id,
        after_state={
            "filename": batch.original_filename,
            "total_rows": batch.total_rows,
            "valid_rows": batch.valid_rows,
            "duplicate_rows": batch.duplicate_rows,
            "failed_rows": batch.failed_rows,
        },
    )
    db.commit()
    db.refresh(batch)
    return batch


def remap_and_revalidate(
    db: Session,
    *,
    batch_id: str,
    column_mapping: Dict[str, Any],
    header_row: int,
    layout_mode: str,
    defaults: Dict[str, Any],
    forced_carrier_id: Optional[str],
    save_profile_name: Optional[str],
    actor: User,
) -> ImportBatch:
    batch = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")
    if batch.status in ("CONFIRMED", "PARTIALLY_IMPORTED", "CANCELLED"):
        raise HTTPException(status_code=400, detail=f"Cannot remap batch in status '{batch.status}'")

    raw_bytes = read_upload(batch.stored_object_key)
    if raw_bytes is None:
        raise HTTPException(status_code=404, detail="Stored upload file missing")

    wb = load_workbook(io.BytesIO(raw_bytes), data_only=True)
    ws = wb.active
    vals = [ws.cell(row=header_row, column=c_idx).value for c_idx in range(1, ws.max_column + 1)]
    headers = [str(v).strip() if v is not None else "" for v in vals]

    batch.detected_headers = headers
    batch.applied_mapping = column_mapping

    if save_profile_name:
        existing_max = (
            db.query(ImportProfile.profile_version)
            .filter(ImportProfile.name == save_profile_name.strip())
            .order_by(ImportProfile.profile_version.desc())
            .first()
        )
        next_ver = (existing_max[0] + 1) if existing_max else 1
        prof = ImportProfile(
            name=save_profile_name.strip(),
            profile_kind="CARRIER_SPECIFIC" if forced_carrier_id else "STANDARD",
            carrier_id=forced_carrier_id,
            profile_version=next_ver,
            layout_mode=layout_mode,
            sheet_selector={"mode": "FIRST"},
            header_detection={"header_row": header_row, "signature_keywords": [h for h in headers if h][:6]},
            column_mappings={k: ([v] if isinstance(v, str) else v) for k, v in column_mapping.items() if v},
            date_formats=["%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%m/%d/%Y"],
            defaults=defaults or {},
            is_active=True,
            created_by=actor.id,
        )
        db.add(prof)
        db.flush()
        batch.profile_id = prof.id

    _validate_and_stage_rows(
        db, batch, ws, header_row, headers, column_mapping, layout_mode, defaults or {}, [], forced_carrier_id=forced_carrier_id
    )
    db.commit()
    db.refresh(batch)
    return batch


def confirm_import_batch(
    db: Session,
    *,
    batch_id: str,
    include_duplicates: bool,
    commit_mode: Optional[str],
    actor: User,
) -> ImportBatch:
    batch = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")
    if batch.status not in ("VALIDATED",):
        raise HTTPException(status_code=400, detail=f"Batch cannot be confirmed from status '{batch.status}'")

    mode = (commit_mode or batch.commit_mode or str(get_setting(db, "IMPORT_COMMIT_MODE", "PARTIAL_VALID_ONLY"))).upper()
    batch.commit_mode = mode

    rows = db.query(ImportRow).filter(ImportRow.batch_id == batch.id).order_by(ImportRow.source_row_no).all()
    has_errors = any(r.validation_status == "ERROR" for r in rows)
    if mode == "ALL_OR_NOTHING" and has_errors:
        raise HTTPException(
            status_code=400,
            detail=f"ALL_OR_NOTHING policy rejected batch: {batch.failed_rows} row(s) have validation errors",
        )

    success = 0
    failed = 0
    try:
        for row in rows:
            if row.validation_status == "ERROR":
                failed += 1
                continue
            if row.validation_status == "WARNING_DUPLICATE" and not include_duplicates:
                row.validation_status = "SKIPPED"
                continue

            np = row.normalized_payload or {}
            payload = {
                "carrier_id": np["carrier_id"],
                "pol_id": np["pol_id"],
                "pod_id": np["pod_id"],
                "equipment_type_id": np["equipment_type_id"],
                "rate_category_id": np["rate_category_id"],
                "commodity_id": np["commodity_id"],
                "primary_currency_code": np["primary_currency_code"],
                "effective_date": date.fromisoformat(np["effective_date"]),
                "expiry_date": date.fromisoformat(np["expiry_date"]),
                "pricing_mode": np.get("pricing_mode", "ITEMIZED"),
                "free_time_combined_days": np.get("free_time_combined_days"),
                "free_time_demurrage_days": np.get("free_time_demurrage_days"),
                "free_time_detention_days": np.get("free_time_detention_days"),
                "container_weight_value": np.get("container_weight_value"),
                "container_weight_unit": np.get("container_weight_unit"),
                "load_port_agent_name": np.get("load_port_agent_name"),
                "remarks": np.get("remarks"),
                "charges": np.get("charges", []),
                "save_as_draft": False,
            }
            ver, _ = create_rate(
                db,
                payload=payload,
                actor=actor,
                source_type="EXCEL_IMPORT",
                import_batch_id=batch.id,
                import_row_no=row.source_row_no,
                commit=False,
            )
            row.created_rate_version_id = ver.id
            row.validation_status = "IMPORTED"
            success += 1

        batch.success_rows = success
        batch.failed_rows = failed
        batch.confirmed_by = actor.id
        batch.confirmed_at = utc_now()
        batch.status = "CONFIRMED" if failed == 0 else "PARTIALLY_IMPORTED"

        log_event(
            db,
            action="IMPORT_CONFIRM",
            entity_type="import_batches",
            entity_id=batch.id,
            actor_user_id=actor.id,
            after_state={"status": batch.status, "commit_mode": mode, "success_rows": success, "failed_rows": failed},
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Import transaction rolled back: {exc}")

    db.refresh(batch)
    return batch


def build_batch_errors_xlsx(db: Session, batch_id: str) -> bytes:
    batch = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")
    rows = db.query(ImportRow).filter(ImportRow.batch_id == batch_id).order_by(ImportRow.source_row_no).all()
    wb = Workbook()
    ws = wb.active
    ws.title = "Validation Report"
    headers = ["Source Row", "Sheet", "Status", "Error Details", "Raw Data"]
    for i, h in enumerate(headers, start=1):
        c = ws.cell(row=1, column=i, value=h)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill(start_color="132958", end_color="132958", fill_type="solid")
    for r_i, row in enumerate(rows, start=2):
        err_text = "; ".join(f"[{e.get('field')}] {e.get('message')}" for e in (row.errors or []))
        ws.cell(row=r_i, column=1, value=row.source_row_no)
        ws.cell(row=r_i, column=2, value=sanitize_excel_text(row.sheet_name or ""))
        ws.cell(row=r_i, column=3, value=row.validation_status)
        ws.cell(row=r_i, column=4, value=sanitize_excel_text(err_text))
        ws.cell(row=r_i, column=5, value=sanitize_excel_text(str(row.raw_payload)))
    for col_i, w in [(1, 12), (2, 16), (3, 18), (4, 52), (5, 60)]:
        ws.column_dimensions[get_column_letter(col_i)].width = w
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
