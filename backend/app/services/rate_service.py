from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.core.database import ensure_utc, utc_now
from app.models import (
    Carrier,
    ChargeType,
    Commodity,
    Currency,
    EquipmentType,
    FreightRateSeries,
    FreightRateVersion,
    LoadPortAgent,
    Port,
    RateCategory,
    RateChargeLine,
    User,
)
from app.services.audit import log_event
from app.services.fx_service import resolve_fx_rate
from app.services.master_data_seed import normalize_key
from app.services.settings_service import (
    business_today,
    end_of_business_day_utc,
    get_setting,
    get_setting_bool,
    get_setting_int,
)

MONEY_Q4 = Decimal("0.0001")
MONEY_Q2 = Decimal("0.01")


def _q_money(val: Decimal, decimals: int = 2) -> str:
    fmt = Decimal("10") ** (-decimals)
    return str(val.quantize(fmt, rounding=ROUND_HALF_UP))


def check_overlaps(
    db: Session,
    *,
    carrier_id: str,
    pol_id: str,
    pod_id: str,
    equipment_type_id: str,
    rate_category_id: str,
    commodity_id: str,
    effective_date: date,
    expiry_date: date,
    exclude_series_id: Optional[str] = None,
) -> List[FreightRateVersion]:
    q = (
        db.query(FreightRateVersion)
        .join(FreightRateSeries, FreightRateSeries.id == FreightRateVersion.series_id)
        .filter(
            FreightRateSeries.carrier_id == carrier_id,
            FreightRateSeries.pol_id == pol_id,
            FreightRateSeries.pod_id == pod_id,
            FreightRateSeries.equipment_type_id == equipment_type_id,
            FreightRateSeries.rate_category_id == rate_category_id,
            FreightRateSeries.commodity_id == commodity_id,
            FreightRateVersion.status == "PUBLISHED",
            FreightRateVersion.effective_date <= expiry_date,
            FreightRateVersion.expiry_date >= effective_date,
        )
    )
    if exclude_series_id:
        q = q.filter(FreightRateSeries.id != exclude_series_id)
    return q.all()


def find_exact_duplicate(
    db: Session,
    *,
    carrier_id: str,
    pol_id: str,
    pod_id: str,
    equipment_type_id: str,
    rate_category_id: str,
    commodity_id: str,
    primary_currency_code: str,
    effective_date: date,
    expiry_date: date,
    basic_amount: Optional[Decimal],
    pricing_mode: str = "ITEMIZED",
    lumpsum_amount: Optional[Decimal] = None,
) -> Optional[FreightRateVersion]:
    candidates = (
        db.query(FreightRateVersion)
        .join(FreightRateSeries, FreightRateSeries.id == FreightRateVersion.series_id)
        .options(joinedload(FreightRateVersion.charge_lines).joinedload(RateChargeLine.charge_type))
        .filter(
            FreightRateSeries.carrier_id == carrier_id,
            FreightRateSeries.pol_id == pol_id,
            FreightRateSeries.pod_id == pod_id,
            FreightRateSeries.equipment_type_id == equipment_type_id,
            FreightRateSeries.rate_category_id == rate_category_id,
            FreightRateSeries.commodity_id == commodity_id,
            FreightRateVersion.primary_currency_code == primary_currency_code,
            FreightRateVersion.effective_date == effective_date,
            FreightRateVersion.expiry_date == expiry_date,
            FreightRateVersion.pricing_mode == pricing_mode,
            FreightRateVersion.status.in_(["PUBLISHED", "DRAFT", "PENDING_APPROVAL"]),
        )
        .all()
    )
    target_code = "LUMPSUM" if pricing_mode == "ALL_IN_LUMPSUM" else "BASIC"
    target_amt = lumpsum_amount if pricing_mode == "ALL_IN_LUMPSUM" else basic_amount
    for cand in candidates:
        cand_amt = next(
            (Decimal(str(cl.amount)) for cl in cand.charge_lines if cl.charge_type.code == target_code and cl.amount is not None),
            None,
        )
        if cand_amt == target_amt:
            return cand
    return None


def _validate_references(db: Session, payload: Dict[str, Any]) -> Tuple[Carrier, Port, Port, EquipmentType, RateCategory, Commodity, Currency]:
    carrier = db.query(Carrier).filter(Carrier.id == payload["carrier_id"], Carrier.is_active.is_(True)).first()
    if not carrier:
        raise HTTPException(status_code=400, detail="Carrier not found or inactive")
    pol = db.query(Port).filter(Port.id == payload["pol_id"], Port.is_active.is_(True)).first()
    if not pol:
        raise HTTPException(status_code=400, detail="POL not found or inactive")
    pod = db.query(Port).filter(Port.id == payload["pod_id"], Port.is_active.is_(True)).first()
    if not pod:
        raise HTTPException(status_code=400, detail="POD not found or inactive")
    if pol.id == pod.id:
        raise HTTPException(status_code=400, detail="POL and POD cannot be identical")
    equip = db.query(EquipmentType).filter(EquipmentType.id == payload["equipment_type_id"], EquipmentType.is_active.is_(True)).first()
    if not equip:
        raise HTTPException(status_code=400, detail="Equipment type not found or inactive")
    cat = db.query(RateCategory).filter(RateCategory.id == payload["rate_category_id"], RateCategory.is_active.is_(True)).first()
    if not cat:
        raise HTTPException(status_code=400, detail="Rate category not found or inactive")
    comm = db.query(Commodity).filter(Commodity.id == payload["commodity_id"], Commodity.is_active.is_(True)).first()
    if not comm:
        raise HTTPException(status_code=400, detail="Commodity not found or inactive")
    ccy = db.query(Currency).filter(Currency.code == payload["primary_currency_code"].upper(), Currency.is_active.is_(True)).first()
    if not ccy:
        raise HTTPException(status_code=400, detail="Unsupported or inactive currency")
    return carrier, pol, pod, equip, cat, comm, ccy


def _build_charge_lines(db: Session, version: FreightRateVersion, raw_charges: List[Dict[str, Any]], default_ccy: str) -> List[RateChargeLine]:
    charge_types = {ct.code: ct for ct in db.query(ChargeType).all()}
    charge_types_by_id = {ct.id: ct for ct in charge_types.values()}
    seen = set()
    lines: List[RateChargeLine] = []
    for item in raw_charges:
        ct = None
        if item.get("charge_type_id"):
            ct = charge_types_by_id.get(item["charge_type_id"])
        elif item.get("charge_code"):
            ct = charge_types.get(str(item["charge_code"]).upper())
        if not ct:
            raise HTTPException(status_code=400, detail=f"Invalid charge type: {item}")
        if ct.id in seen:
            raise HTTPException(status_code=400, detail=f"Duplicate charge component: {ct.code}")
        seen.add(ct.id)

        ccy_code = str(item.get("currency_code") or default_ccy).upper()
        if not db.query(Currency).filter(Currency.code == ccy_code, Currency.is_active.is_(True)).first():
            raise HTTPException(status_code=400, detail=f"Unsupported charge currency: {ccy_code}")

        raw_amt = item.get("amount")
        amt: Optional[Decimal] = None
        if raw_amt is not None and str(raw_amt).strip() != "":
            amt = Decimal(str(raw_amt)).quantize(MONEY_Q4, rounding=ROUND_HALF_UP)
            if amt < 0:
                raise HTTPException(status_code=400, detail=f"Charge {ct.code} cannot be negative")

        val_type = str(item.get("value_type") or "FLAT_AMOUNT").upper()
        if val_type not in ("FLAT_AMOUNT", "PERCENT_OF_BASIC"):
            raise HTTPException(status_code=400, detail=f"Invalid value_type for {ct.code}: {val_type}")

        basis = str(item.get("charge_basis") or ct.default_basis or "UNKNOWN").upper()
        if basis not in ("PER_CONTAINER", "PER_TEU", "PER_BL", "PER_SHIPMENT", "PER_MT", "FLAT", "UNKNOWN"):
            raise HTTPException(status_code=400, detail=f"Invalid charge_basis for {ct.code}: {basis}")

        lines.append(
            RateChargeLine(
                rate_version_id=version.id,
                charge_type_id=ct.id,
                currency_code=ccy_code,
                value_type=val_type,
                amount=amt,
                charge_basis=basis,
                notes=item.get("notes"),
            )
        )
    return lines


def _auto_compute_itemized_lumpsum(db: Session, version: FreightRateVersion, lines: List[RateChargeLine]) -> None:
    """In ITEMIZED mode, automatically set/replace the LUMPSUM charge line with the sum of all non-lumpsum charges."""
    if version.pricing_mode != "ITEMIZED":
        return
    ct_map = {ct.code: ct for ct in db.query(ChargeType).all()}
    ct_by_id = {ct.id: ct for ct in ct_map.values()}
    lump_ct = ct_map.get("LUMPSUM")
    if not lump_ct:
        return

    basic_amt = None
    for ln in lines:
        ct = ct_by_id.get(ln.charge_type_id)
        if ct and ct.is_basic and ln.amount is not None:
            basic_amt = Decimal(str(ln.amount))
            break

    total = Decimal("0")
    any_amount = False
    ccys = set()
    for ln in lines:
        ct = ct_by_id.get(ln.charge_type_id)
        if not ct or ct.is_lumpsum or ln.amount is None:
            continue
        raw = Decimal(str(ln.amount))
        if ln.value_type == "PERCENT_OF_BASIC":
            if basic_amt is None:
                continue
            amt = (basic_amt * raw / Decimal("100")).quantize(MONEY_Q4, rounding=ROUND_HALF_UP)
        else:
            amt = raw
        total += amt
        ccys.add(ln.currency_code)
        any_amount = True

    if not any_amount or len(ccys) != 1:
        return

    total_ccy = next(iter(ccys))
    existing_lump = next((ln for ln in lines if ln.charge_type_id == lump_ct.id), None)
    if existing_lump:
        existing_lump.amount = total.quantize(MONEY_Q4, rounding=ROUND_HALF_UP)
        existing_lump.currency_code = total_ccy
        existing_lump.value_type = "FLAT_AMOUNT"
        existing_lump.notes = "Auto-calculated sum of all itemized charges"
    else:
        lines.append(
            RateChargeLine(
                rate_version_id=version.id,
                charge_type_id=lump_ct.id,
                currency_code=total_ccy,
                value_type="FLAT_AMOUNT",
                amount=total.quantize(MONEY_Q4, rounding=ROUND_HALF_UP),
                charge_basis=lump_ct.default_basis or "UNKNOWN",
                notes="Auto-calculated sum of all itemized charges",
            )
        )


def _resolve_load_port_agent(
    db: Session,
    agent_id: Optional[str],
    agent_name: Optional[str],
) -> Tuple[Optional[str], Optional[str]]:
    if agent_id:
        ag = db.query(LoadPortAgent).filter(LoadPortAgent.id == agent_id, LoadPortAgent.is_active.is_(True)).first()
        if not ag:
            raise HTTPException(status_code=400, detail="Load port agent not found or inactive")
        return ag.id, ag.name
    if agent_name is not None:
        cleaned = str(agent_name).strip()[:160]
        if not cleaned:
            return None, None
        matched = db.query(LoadPortAgent).filter(LoadPortAgent.normalized_name == normalize_key(cleaned)).first()
        if matched:
            return matched.id, matched.name
        return None, cleaned
    return None, None


def create_rate(
    db: Session,
    *,
    payload: Dict[str, Any],
    actor: User,
    source_type: str = "MANUAL",
    import_batch_id: Optional[str] = None,
    import_row_no: Optional[int] = None,
    commit: bool = True,
) -> Tuple[FreightRateVersion, List[str]]:
    carrier, pol, pod, equip, cat, comm, ccy = _validate_references(db, payload)
    eff: date = payload["effective_date"]
    exp: date = payload["expiry_date"]
    if exp < eff:
        raise HTTPException(status_code=400, detail="Expiry date must be on or after effective date")

    warnings: List[str] = []
    pricing_mode_check = str(payload.get("pricing_mode") or "ITEMIZED").upper()
    if source_type == "MANUAL":
        raw_basic = next(
            (cl.get("amount") for cl in (payload.get("charges") or []) if str(cl.get("charge_code", "")).upper() == "BASIC" and cl.get("amount") not in (None, "")),
            None,
        )
        raw_lump = next(
            (cl.get("amount") for cl in (payload.get("charges") or []) if str(cl.get("charge_code", "")).upper() == "LUMPSUM" and cl.get("amount") not in (None, "")),
            None,
        )
        basic_dec = Decimal(str(raw_basic)).quantize(MONEY_Q4, rounding=ROUND_HALF_UP) if raw_basic is not None else None
        lump_dec = Decimal(str(raw_lump)).quantize(MONEY_Q4, rounding=ROUND_HALF_UP) if raw_lump is not None else None
        dup = find_exact_duplicate(
            db,
            carrier_id=carrier.id,
            pol_id=pol.id,
            pod_id=pod.id,
            equipment_type_id=equip.id,
            rate_category_id=cat.id,
            commodity_id=comm.id,
            primary_currency_code=ccy.code,
            effective_date=eff,
            expiry_date=exp,
            basic_amount=basic_dec,
            pricing_mode=pricing_mode_check,
            lumpsum_amount=lump_dec,
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate rate already exists (v{dup.version_no}, {dup.status}). Open Rate History and use Revise instead.",
            )

    overlap_policy = str(get_setting(db, "OVERLAP_POLICY", "WARN_ALLOW"))
    overlaps = check_overlaps(
        db,
        carrier_id=carrier.id,
        pol_id=pol.id,
        pod_id=pod.id,
        equipment_type_id=equip.id,
        rate_category_id=cat.id,
        commodity_id=comm.id,
        effective_date=eff,
        expiry_date=exp,
    )
    if overlaps:
        if overlap_policy == "REJECT":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Overlapping validity period exists for {carrier.name} ({pol.name} -> {pod.name}, {equip.display_name})",
            )
        warnings.append(f"Overlaps with {len(overlaps)} existing published rate(s) on this lane/equipment.")

    save_as_draft = bool(payload.get("save_as_draft", False))
    if save_as_draft and not get_setting_bool(db, "ENABLE_DRAFT_RATES", True):
        raise HTTPException(status_code=400, detail="Draft rates are disabled by system configuration")

    require_approval = get_setting_bool(db, "REQUIRE_REVISION_APPROVAL", False)
    if save_as_draft:
        initial_status = "DRAFT"
    elif require_approval:
        initial_status = "PENDING_APPROVAL"
    else:
        initial_status = "PUBLISHED"

    pricing_mode = str(payload.get("pricing_mode") or "ITEMIZED").upper()
    if pricing_mode not in ("ITEMIZED", "ALL_IN_LUMPSUM", "ITEMIZED_PLUS_LUMPSUM"):
        raise HTTPException(status_code=400, detail=f"Invalid pricing_mode: {pricing_mode}")

    weight_val = payload.get("container_weight_value")
    weight_unit = payload.get("container_weight_unit")
    if weight_val is not None:
        weight_val = Decimal(str(weight_val))
        if weight_val <= 0:
            raise HTTPException(status_code=400, detail="Container weight must be positive")
        if not weight_unit:
            weight_unit = str(get_setting(db, "DEFAULT_WEIGHT_UNIT", "MT"))

    series = FreightRateSeries(
        carrier_id=carrier.id,
        pol_id=pol.id,
        pod_id=pod.id,
        equipment_type_id=equip.id,
        rate_category_id=cat.id,
        commodity_id=comm.id,
        created_by=actor.id,
    )
    db.add(series)
    db.flush()

    agent_id_val, agent_name_val = _resolve_load_port_agent(
        db,
        payload.get("load_port_agent_id"),
        payload.get("load_port_agent_name"),
    )

    version = FreightRateVersion(
        series_id=series.id,
        version_no=1,
        previous_version_id=None,
        status=initial_status,
        pricing_mode=pricing_mode,
        primary_currency_code=ccy.code,
        effective_date=eff,
        expiry_date=exp,
        free_time_combined_days=payload.get("free_time_combined_days"),
        free_time_demurrage_days=payload.get("free_time_demurrage_days"),
        free_time_detention_days=payload.get("free_time_detention_days"),
        free_time_notes=payload.get("free_time_notes"),
        container_weight_value=weight_val,
        container_weight_unit=weight_unit,
        load_port_agent_id=agent_id_val,
        load_port_agent_name=agent_name_val,
        remarks=payload.get("remarks"),
        revision_reason=None,
        source_type=source_type,
        import_batch_id=import_batch_id,
        import_row_no=import_row_no,
        entry_date=business_today(db),
        submitted_by=actor.id,
        submitted_at=utc_now(),
    )
    db.add(version)
    db.flush()

    lines = _build_charge_lines(db, version, payload.get("charges") or [], ccy.code)
    _auto_compute_itemized_lumpsum(db, version, lines)
    for ln in lines:
        db.add(ln)

    log_event(
        db,
        action="RATE_CREATE",
        entity_type="freight_rate_versions",
        entity_id=version.id,
        actor_user_id=actor.id,
        after_state={
            "series_id": series.id,
            "carrier": carrier.name,
            "pol": pol.name,
            "pod": pod.name,
            "equipment": equip.display_name,
            "status": initial_status,
            "currency": ccy.code,
            "effective_date": eff.isoformat(),
            "expiry_date": exp.isoformat(),
            "source_type": source_type,
        },
    )
    if commit:
        db.commit()
        db.refresh(version)
    return version, warnings


def revise_rate(
    db: Session,
    *,
    series_id: str,
    payload: Dict[str, Any],
    actor: User,
) -> FreightRateVersion:
    series = db.query(FreightRateSeries).filter(FreightRateSeries.id == series_id).first()
    if not series:
        raise HTTPException(status_code=404, detail="Rate series not found")

    reason = (payload.get("revision_reason") or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Revision reason is mandatory when revising an existing rate")

    latest = (
        db.query(FreightRateVersion)
        .filter(FreightRateVersion.series_id == series_id)
        .order_by(FreightRateVersion.version_no.desc())
        .first()
    )
    if not latest:
        raise HTTPException(status_code=404, detail="Existing rate version not found")

    eff: date = payload.get("effective_date") or latest.effective_date
    exp: date = payload.get("expiry_date") or latest.expiry_date
    if exp < eff:
        raise HTTPException(status_code=400, detail="Expiry date must be on or after effective date")

    ccy_code = str(payload.get("primary_currency_code") or latest.primary_currency_code).upper()
    if not db.query(Currency).filter(Currency.code == ccy_code, Currency.is_active.is_(True)).first():
        raise HTTPException(status_code=400, detail=f"Unsupported currency: {ccy_code}")

    require_approval = get_setting_bool(db, "REQUIRE_REVISION_APPROVAL", False)
    save_as_draft = bool(payload.get("save_as_draft", False))
    if save_as_draft:
        new_status = "DRAFT"
    elif require_approval:
        new_status = "PENDING_APPROVAL"
    else:
        new_status = "PUBLISHED"

    now = utc_now()
    if new_status == "PUBLISHED":
        # Non-destructive supersede: only status + superseded_at change on prior published version(s)
        prior_published = (
            db.query(FreightRateVersion)
            .filter(FreightRateVersion.series_id == series_id, FreightRateVersion.status == "PUBLISHED")
            .all()
        )
        for pv in prior_published:
            pv.status = "SUPERSEDED"
            pv.superseded_at = now

    weight_val = payload.get("container_weight_value")
    if weight_val is None:
        weight_val = latest.container_weight_value
    else:
        weight_val = Decimal(str(weight_val))
    weight_unit = payload.get("container_weight_unit")
    if weight_unit is None:
        weight_unit = latest.container_weight_unit

    def _keep(key: str, prev_val):
        val = payload.get(key)
        return prev_val if val is None else val

    if payload.get("load_port_agent_id") is not None or payload.get("load_port_agent_name") is not None:
        rev_agent_id, rev_agent_name = _resolve_load_port_agent(
            db,
            payload.get("load_port_agent_id") or None,
            payload.get("load_port_agent_name"),
        )
    else:
        rev_agent_id, rev_agent_name = latest.load_port_agent_id, latest.load_port_agent_name

    new_version = FreightRateVersion(
        series_id=series_id,
        version_no=latest.version_no + 1,
        previous_version_id=latest.id,
        status=new_status,
        pricing_mode=str(payload.get("pricing_mode") or latest.pricing_mode).upper(),
        primary_currency_code=ccy_code,
        effective_date=eff,
        expiry_date=exp,
        free_time_combined_days=_keep("free_time_combined_days", latest.free_time_combined_days),
        free_time_demurrage_days=_keep("free_time_demurrage_days", latest.free_time_demurrage_days),
        free_time_detention_days=_keep("free_time_detention_days", latest.free_time_detention_days),
        free_time_notes=_keep("free_time_notes", latest.free_time_notes),
        container_weight_value=weight_val,
        container_weight_unit=weight_unit,
        load_port_agent_id=rev_agent_id,
        load_port_agent_name=rev_agent_name,
        remarks=_keep("remarks", latest.remarks),
        revision_reason=reason,
        source_type="MANUAL",
        entry_date=business_today(db),
        submitted_by=actor.id,
        submitted_at=now,
    )
    db.add(new_version)
    db.flush()

    lines = _build_charge_lines(db, new_version, payload.get("charges") or [], ccy_code)
    _auto_compute_itemized_lumpsum(db, new_version, lines)
    for ln in lines:
        db.add(ln)

    log_event(
        db,
        action="RATE_REVISE",
        entity_type="freight_rate_versions",
        entity_id=new_version.id,
        actor_user_id=actor.id,
        before_state={"version_id": latest.id, "version_no": latest.version_no, "status": latest.status},
        after_state={
            "series_id": series_id,
            "version_no": new_version.version_no,
            "status": new_status,
            "effective_date": eff.isoformat(),
            "expiry_date": exp.isoformat(),
            "currency": ccy_code,
        },
        reason=reason,
    )
    db.commit()
    db.refresh(new_version)
    return new_version


def approve_or_publish_version(db: Session, *, version_id: str, actor: User, action_type: str = "PUBLISH") -> FreightRateVersion:
    ver = db.query(FreightRateVersion).filter(FreightRateVersion.id == version_id).first()
    if not ver:
        raise HTTPException(status_code=404, detail="Rate version not found")
    if ver.status not in ("DRAFT", "PENDING_APPROVAL"):
        raise HTTPException(status_code=400, detail=f"Cannot {action_type.lower()} version in status '{ver.status}'")

    now = utc_now()
    old_status = ver.status
    prior_published = (
        db.query(FreightRateVersion)
        .filter(
            FreightRateVersion.series_id == ver.series_id,
            FreightRateVersion.status == "PUBLISHED",
            FreightRateVersion.id != ver.id,
        )
        .all()
    )
    for pv in prior_published:
        pv.status = "SUPERSEDED"
        pv.superseded_at = now

    ver.status = "PUBLISHED"
    if action_type == "APPROVE":
        ver.approved_by = actor.id
        ver.approved_at = now

    log_event(
        db,
        action=f"RATE_{action_type}",
        entity_type="freight_rate_versions",
        entity_id=ver.id,
        actor_user_id=actor.id,
        before_state={"status": old_status},
        after_state={"status": "PUBLISHED"},
    )
    db.commit()
    db.refresh(ver)
    return ver


def archive_rate_version(db: Session, *, version_id: str, actor: User, reason: str) -> FreightRateVersion:
    """Controlled, audited soft-delete (ARCHIVED). Never physically deletes historical pricing rows."""
    clean_reason = (reason or "").strip()
    if not clean_reason:
        raise HTTPException(status_code=400, detail="A reason is required to archive/remove a rate entry")
    ver = db.query(FreightRateVersion).filter(FreightRateVersion.id == version_id).first()
    if not ver:
        raise HTTPException(status_code=404, detail="Rate version not found")
    if ver.status == "ARCHIVED":
        raise HTTPException(status_code=400, detail="Rate version is already archived")

    old_status = ver.status
    ver.status = "ARCHIVED"
    log_event(
        db,
        action="RATE_ARCHIVE",
        entity_type="freight_rate_versions",
        entity_id=ver.id,
        actor_user_id=actor.id,
        before_state={"status": old_status, "series_id": ver.series_id, "version_no": ver.version_no},
        after_state={"status": "ARCHIVED"},
        reason=clean_reason,
    )
    db.commit()
    db.refresh(ver)
    return ver


def compute_charge_breakdown_and_total(
    db: Session,
    version: FreightRateVersion,
    *,
    target_currency: Optional[str] = None,
    fx_date: Optional[date] = None,
    money_decimals: int = 2,
) -> Dict[str, Any]:
    """
    Honest total computation:
    - Distinguishes NULL (not quoted) vs 0 (explicitly included zero).
    - Resolves PERCENT_OF_BASIC against BASIC line if present.
    - Never silently sums mixed currencies without an FX snapshot.
    - Never claims COMPLETE total if basis is UNKNOWN or mixed across lines.
    """
    lines = sorted(version.charge_lines, key=lambda l: l.charge_type.sort_order)
    basic_line = next((l for l in lines if l.charge_type.is_basic and l.amount is not None), None)
    basic_amt = Decimal(str(basic_line.amount)) if basic_line else None
    basic_ccy = basic_line.currency_code if basic_line else version.primary_currency_code

    fx_cache: Dict[str, Optional[Dict[str, Any]]] = {}
    conv_notes: List[Dict[str, Any]] = []
    missing_charges: List[str] = []
    bases_seen = set()
    currencies_seen = set()
    has_unknown_basis = False
    fx_missing = False
    total_orig: Optional[Decimal] = Decimal("0")
    total_conv: Optional[Decimal] = Decimal("0") if target_currency else None
    target_ccy = target_currency.upper() if target_currency else None
    eff_fx_date = fx_date or version.entry_date

    def _get_fx(src: str, dst: str) -> Optional[Dict[str, Any]]:
        key = f"{src}->{dst}"
        if key not in fx_cache:
            fx_cache[key] = resolve_fx_rate(db, src, dst, eff_fx_date)
        return fx_cache[key]

    charge_rows: List[Dict[str, Any]] = []
    for ln in lines:
        ct = ln.charge_type
        is_null = ln.amount is None
        is_included_in_mode = True
        if version.pricing_mode == "ALL_IN_LUMPSUM" and not ct.is_lumpsum:
            is_included_in_mode = False
        elif version.pricing_mode == "ITEMIZED" and ct.is_lumpsum:
            is_included_in_mode = False

        effective_amt: Optional[Decimal] = None
        if not is_null:
            raw_amt = Decimal(str(ln.amount))
            if ln.value_type == "PERCENT_OF_BASIC":
                if basic_amt is not None:
                    effective_amt = (basic_amt * raw_amt / Decimal("100")).quantize(MONEY_Q4, rounding=ROUND_HALF_UP)
                    eff_ccy = basic_ccy
                else:
                    eff_ccy = ln.currency_code
            else:
                effective_amt = raw_amt
                eff_ccy = ln.currency_code
        else:
            eff_ccy = ln.currency_code

        conv_amt: Optional[Decimal] = None
        fx_info = None
        if effective_amt is not None and target_ccy:
            fx_info = _get_fx(eff_ccy, target_ccy)
            if fx_info:
                conv_amt = (effective_amt * fx_info["rate"]).quantize(MONEY_Q4, rounding=ROUND_HALF_UP)
                if eff_ccy != target_ccy and not any(n["base"] == eff_ccy and n["target"] == target_ccy for n in conv_notes):
                    conv_notes.append({
                        "base": eff_ccy,
                        "target": target_ccy,
                        "rate": str(fx_info["rate"]),
                        "rate_date": fx_info["rate_date"].isoformat(),
                        "source": fx_info["source"],
                        "is_override": fx_info["is_override"],
                        "is_stale": fx_info["is_stale"],
                        "is_fallback_date": fx_info["is_fallback_date"],
                    })
            elif is_included_in_mode:
                fx_missing = True

        if is_included_in_mode:
            if is_null:
                missing_charges.append(ct.code)
            else:
                currencies_seen.add(eff_ccy)
                if ln.charge_basis == "UNKNOWN":
                    has_unknown_basis = True
                else:
                    bases_seen.add(ln.charge_basis)
                if effective_amt is not None:
                    if total_orig is not None:
                        total_orig += effective_amt
                    if total_conv is not None and conv_amt is not None:
                        total_conv += conv_amt

        charge_rows.append({
            "charge_type_id": ct.id,
            "charge_code": ct.code,
            "charge_name": ct.name,
            "is_basic": ct.is_basic,
            "is_lumpsum": ct.is_lumpsum,
            "currency_code": eff_ccy,
            "value_type": ln.value_type,
            "raw_amount": _q_money(Decimal(str(ln.amount)), money_decimals) if ln.amount is not None else None,
            "effective_amount": _q_money(effective_amt, money_decimals) if effective_amt is not None else None,
            "converted_amount": _q_money(conv_amt, money_decimals) if conv_amt is not None else None,
            "charge_basis": ln.charge_basis,
            "included_in_total": is_included_in_mode,
            "notes": ln.notes,
        })

    # In ITEMIZED mode, always expose auto-calculated LUMPSUM row (covers older rows saved before this change)
    if version.pricing_mode == "ITEMIZED" and total_orig is not None and len(currencies_seen) == 1:
        itemized_ccy = next(iter(currencies_seen))
        auto_orig = _q_money(total_orig, money_decimals)
        auto_conv = None
        if target_ccy:
            if itemized_ccy == target_ccy:
                auto_conv = auto_orig
            elif not fx_missing and total_conv is not None:
                auto_conv = _q_money(total_conv, money_decimals)
        lump_row = next((r for r in charge_rows if r["charge_code"] == "LUMPSUM"), None)
        if lump_row:
            lump_row["effective_amount"] = auto_orig
            lump_row["converted_amount"] = auto_conv
            lump_row["currency_code"] = itemized_ccy
            if not lump_row.get("notes"):
                lump_row["notes"] = "Auto-calculated sum of all itemized charges"
        else:
            lump_ct = db.info.get("_lumpsum_ct")
            if lump_ct is None:
                lump_ct = db.query(ChargeType).filter(ChargeType.code == "LUMPSUM").first()
                db.info["_lumpsum_ct"] = lump_ct or False
            if lump_ct:
                charge_rows.append({
                    "charge_type_id": lump_ct.id,
                    "charge_code": "LUMPSUM",
                    "charge_name": lump_ct.name,
                    "is_basic": False,
                    "is_lumpsum": True,
                    "currency_code": itemized_ccy,
                    "value_type": "FLAT_AMOUNT",
                    "raw_amount": auto_orig,
                    "effective_amount": auto_orig,
                    "converted_amount": auto_conv,
                    "charge_basis": lump_ct.default_basis,
                    "included_in_total": False,
                    "notes": "Auto-calculated sum of all itemized charges",
                })

    # Determine honest total_status
    if len(currencies_seen) > 1:
        total_orig_out = None
        total_status = "MIXED_CURRENCY"
    elif has_unknown_basis:
        total_orig_out = _q_money(total_orig, money_decimals) if total_orig is not None else None
        total_status = "UNSPECIFIED_BASIS"
    elif len(bases_seen) > 1:
        total_orig_out = None
        total_status = "MIXED_BASIS"
    elif missing_charges:
        total_orig_out = _q_money(total_orig, money_decimals) if total_orig is not None else None
        total_status = "PARTIAL_MISSING_CHARGES"
    else:
        total_orig_out = _q_money(total_orig, money_decimals) if total_orig is not None else None
        total_status = "COMPLETE"

    total_conv_out = None
    if target_ccy and not fx_missing and total_conv is not None and len(bases_seen) <= 1:
        total_conv_out = _q_money(total_conv, money_decimals)

    return {
        "charges": charge_rows,
        "original_total_sum": total_orig_out,
        "converted_total_sum": total_conv_out,
        "converted_currency": target_ccy,
        "total_status": total_status,
        "missing_charge_codes": missing_charges,
        "fx_missing": fx_missing,
        "fx_applied": conv_notes,
        "has_stale_fx": any(n["is_stale"] for n in conv_notes),
    }


def serialize_rate_version(
    db: Session,
    version: FreightRateVersion,
    *,
    include_audit_meta: bool,
    target_currency: Optional[str] = None,
    fx_date: Optional[date] = None,
    today: Optional[date] = None,
) -> Dict[str, Any]:
    s = version.series
    ref_today = today or business_today(db)
    money_dec = get_setting_int(db, "MONEY_DISPLAY_DECIMALS", 2)
    breakdown = compute_charge_breakdown_and_total(
        db, version, target_currency=target_currency, fx_date=fx_date, money_decimals=money_dec
    )

    is_expired = version.expiry_date < ref_today
    is_future = version.effective_date > ref_today
    validity_flag = "EXPIRED" if is_expired else ("UPCOMING" if is_future else "ACTIVE")

    data: Dict[str, Any] = {
        "version_id": version.id,
        "series_id": version.series_id,
        "version_no": version.version_no,
        "previous_version_id": version.previous_version_id,
        "status": version.status,
        "validity_flag": validity_flag,
        "pricing_mode": version.pricing_mode,
        "carrier": {"id": s.carrier.id, "name": s.carrier.name, "scac_code": s.carrier.scac_code},
        "pol": {"id": s.pol.id, "name": s.pol.name, "country": s.pol.country, "unlocode": s.pol.unlocode, "location_type": s.pol.location_type},
        "pod": {"id": s.pod.id, "name": s.pod.name, "country": s.pod.country, "unlocode": s.pod.unlocode, "location_type": s.pod.location_type},
        "equipment_type": {"id": s.equipment_type.id, "code": s.equipment_type.code, "display_name": s.equipment_type.display_name},
        "rate_category": {"id": s.rate_category.id, "code": s.rate_category.code, "name": s.rate_category.name},
        "commodity": {"id": s.commodity.id, "code": s.commodity.code, "name": s.commodity.name, "is_restricted": s.commodity.is_restricted},
        "primary_currency_code": version.primary_currency_code,
        "effective_date": version.effective_date.isoformat(),
        "expiry_date": version.expiry_date.isoformat(),
        "entry_date": version.entry_date.isoformat(),
        "submitted_at": ensure_utc(version.submitted_at).isoformat() if version.submitted_at else None,
        "superseded_at": ensure_utc(version.superseded_at).isoformat() if version.superseded_at else None,
        "free_time_combined_days": version.free_time_combined_days,
        "free_time_demurrage_days": version.free_time_demurrage_days,
        "free_time_detention_days": version.free_time_detention_days,
        "free_time_notes": version.free_time_notes,
        "container_weight_value": str(version.container_weight_value) if version.container_weight_value is not None else None,
        "container_weight_unit": version.container_weight_unit,
        "load_port_agent_id": version.load_port_agent_id,
        "load_port_agent_name": version.load_port_agent_name,
        "remarks": version.remarks,
        "source_type": version.source_type,
        **breakdown,
    }
    if include_audit_meta:
        data["submitted_by"] = {"id": version.submitter.id, "full_name": version.submitter.full_name, "email": version.submitter.email} if version.submitter else None
        data["revision_reason"] = version.revision_reason
        data["approved_at"] = ensure_utc(version.approved_at).isoformat() if version.approved_at else None
    else:
        data["submitted_by"] = None
        data["revision_reason"] = None
    return data


def query_rates_as_of(
    db: Session,
    *,
    pol_id: Optional[str] = None,
    pod_id: Optional[str] = None,
    carrier_id: Optional[str] = None,
    equipment_type_id: Optional[str] = None,
    commodity_id: Optional[str] = None,
    rate_category_id: Optional[str] = None,
    currency_code: Optional[str] = None,
    enquiry_date: Optional[date] = None,
    as_of_mode: Optional[str] = None,
    include_drafts: bool = False,
    include_expired: bool = False,
    include_archived: bool = False,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
) -> List[FreightRateVersion]:
    ref_date = enquiry_date or business_today(db)
    mode = (as_of_mode or str(get_setting(db, "DEFAULT_AS_OF_MODE", "VALIDITY_WINDOW"))).upper()

    q = (
        db.query(FreightRateVersion)
        .join(FreightRateSeries, FreightRateSeries.id == FreightRateVersion.series_id)
        .options(
            joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.carrier),
            joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.pol),
            joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.pod),
            joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.equipment_type),
            joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.rate_category),
            joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.commodity),
            joinedload(FreightRateVersion.charge_lines).joinedload(RateChargeLine.charge_type),
            joinedload(FreightRateVersion.submitter),
        )
    )

    if pol_id:
        q = q.filter(FreightRateSeries.pol_id == pol_id)
    if pod_id:
        q = q.filter(FreightRateSeries.pod_id == pod_id)
    if carrier_id:
        q = q.filter(FreightRateSeries.carrier_id == carrier_id)
    if equipment_type_id:
        q = q.filter(FreightRateSeries.equipment_type_id == equipment_type_id)
    if commodity_id:
        q = q.filter(FreightRateSeries.commodity_id == commodity_id)
    if rate_category_id:
        q = q.filter(FreightRateSeries.rate_category_id == rate_category_id)
    if currency_code:
        q = q.filter(FreightRateVersion.primary_currency_code == currency_code.upper())

    if date_from:
        q = q.filter(FreightRateVersion.entry_date >= date_from)
    if date_to:
        q = q.filter(FreightRateVersion.entry_date <= date_to)

    if include_expired:
        statuses = ["PUBLISHED", "SUPERSEDED"]
        if include_archived:
            statuses.append("ARCHIVED")
        if include_drafts:
            statuses.extend(["DRAFT", "PENDING_APPROVAL"])
        q = q.filter(FreightRateVersion.status.in_(statuses))
        return q.order_by(FreightRateVersion.entry_date.desc(), FreightRateVersion.submitted_at.desc(), FreightRateVersion.version_no.desc()).all()

    statuses = ["PUBLISHED", "SUPERSEDED"] if mode in ("VALIDITY_WINDOW", "TRANSACTION_TIME") else ["PUBLISHED"]
    if include_drafts:
        statuses.append("DRAFT")
    q = q.filter(FreightRateVersion.status.in_(statuses))

    if mode == "TRANSACTION_TIME":
        eod_utc = end_of_business_day_utc(db, ref_date)
        q = q.filter(
            FreightRateVersion.submitted_at <= eod_utc,
            or_(FreightRateVersion.superseded_at.is_(None), FreightRateVersion.superseded_at > eod_utc),
            FreightRateVersion.effective_date <= ref_date,
            FreightRateVersion.expiry_date >= ref_date,
        )
    else:
        q = q.filter(
            FreightRateVersion.effective_date <= ref_date,
            FreightRateVersion.expiry_date >= ref_date,
        )

    candidates = q.order_by(
        FreightRateVersion.series_id,
        FreightRateVersion.submitted_at.desc(),
        FreightRateVersion.version_no.desc(),
    ).all()

    # Keep latest applicable version per series_id
    picked: Dict[str, FreightRateVersion] = {}
    for v in candidates:
        if v.series_id not in picked:
            picked[v.series_id] = v
    return sorted(picked.values(), key=lambda x: (x.series.carrier.name.lower(), x.series.equipment_type.sort_order))
