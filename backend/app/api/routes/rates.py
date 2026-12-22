from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.permissions import can_view_audit_meta, get_effective_permissions, require_permission
from app.models import FreightRateSeries, FreightRateVersion, RateChargeLine, User
from app.services.rate_service import (
    approve_or_publish_version,
    archive_rate_version,
    create_rate,
    query_rates_as_of,
    revise_rate,
    serialize_rate_version,
)

router = APIRouter(prefix="/rates", tags=["Rates"])


class ChargeLineIn(BaseModel):
    charge_type_id: Optional[str] = None
    charge_code: Optional[str] = None
    currency_code: Optional[str] = None
    value_type: str = "FLAT_AMOUNT"
    amount: Optional[Decimal] = None
    charge_basis: Optional[str] = None
    notes: Optional[str] = None


class RateCreateIn(BaseModel):
    carrier_id: str
    pol_id: str
    pod_id: str
    equipment_type_id: str
    rate_category_id: str
    commodity_id: str
    primary_currency_code: str = "USD"
    effective_date: date
    expiry_date: date
    pricing_mode: str = "ITEMIZED"
    free_time_combined_days: Optional[int] = None
    free_time_demurrage_days: Optional[int] = None
    free_time_detention_days: Optional[int] = None
    free_time_notes: Optional[str] = None
    container_weight_value: Optional[Decimal] = None
    container_weight_unit: Optional[str] = None
    load_port_agent_id: Optional[str] = None
    load_port_agent_name: Optional[str] = None
    remarks: Optional[str] = None
    save_as_draft: bool = False
    charges: List[ChargeLineIn]


class RateReviseIn(BaseModel):
    revision_reason: str
    primary_currency_code: Optional[str] = None
    effective_date: Optional[date] = None
    expiry_date: Optional[date] = None
    pricing_mode: Optional[str] = None
    free_time_combined_days: Optional[int] = None
    free_time_demurrage_days: Optional[int] = None
    free_time_detention_days: Optional[int] = None
    free_time_notes: Optional[str] = None
    container_weight_value: Optional[Decimal] = None
    container_weight_unit: Optional[str] = None
    load_port_agent_id: Optional[str] = None
    load_port_agent_name: Optional[str] = None
    remarks: Optional[str] = None
    save_as_draft: bool = False
    charges: List[ChargeLineIn]


@router.get("")
def list_current_rates(
    pol_id: Optional[str] = None,
    pod_id: Optional[str] = None,
    carrier_id: Optional[str] = None,
    equipment_type_id: Optional[str] = None,
    commodity_id: Optional[str] = None,
    rate_category_id: Optional[str] = None,
    currency_code: Optional[str] = None,
    enquiry_date: Optional[date] = None,
    target_currency: Optional[str] = None,
    include_drafts: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:read_current")),
):
    perms = get_effective_permissions(db, user.id)
    allow_drafts = include_drafts and ("rate:create" in perms or "rate:revise" in perms)
    rows = query_rates_as_of(
        db,
        pol_id=pol_id,
        pod_id=pod_id,
        carrier_id=carrier_id,
        equipment_type_id=equipment_type_id,
        commodity_id=commodity_id,
        rate_category_id=rate_category_id,
        currency_code=currency_code,
        enquiry_date=enquiry_date,
        include_drafts=allow_drafts,
    )
    show_meta = can_view_audit_meta(db, user)
    return {
        "count": len(rows),
        "items": [
            serialize_rate_version(db, v, include_audit_meta=show_meta, target_currency=target_currency, fx_date=enquiry_date)
            for v in rows
        ],
    }


@router.get("/history")
def list_rate_history(
    pol_id: Optional[str] = None,
    pod_id: Optional[str] = None,
    carrier_id: Optional[str] = None,
    equipment_type_id: Optional[str] = None,
    commodity_id: Optional[str] = None,
    rate_category_id: Optional[str] = None,
    currency_code: Optional[str] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    target_currency: Optional[str] = None,
    include_archived: bool = False,
    include_drafts: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:read_history")),
):
    perms = get_effective_permissions(db, user.id)
    allow_archived = include_archived and ("rate:archive" in perms)
    allow_drafts = include_drafts and ("rate:create" in perms or "rate:revise" in perms)
    rows = query_rates_as_of(
        db,
        pol_id=pol_id,
        pod_id=pod_id,
        carrier_id=carrier_id,
        equipment_type_id=equipment_type_id,
        commodity_id=commodity_id,
        rate_category_id=rate_category_id,
        currency_code=currency_code,
        date_from=date_from,
        date_to=date_to,
        include_expired=True,
        include_archived=allow_archived,
        include_drafts=allow_drafts,
    )
    show_meta = can_view_audit_meta(db, user)
    return {
        "count": len(rows),
        "items": [
            serialize_rate_version(db, v, include_audit_meta=show_meta, target_currency=target_currency, fx_date=v.entry_date)
            for v in rows
        ],
    }


@router.post("", status_code=201)
def create_new_rate(
    payload: RateCreateIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:create")),
):
    ver, warnings = create_rate(db, payload=payload.model_dump(), actor=user, source_type="MANUAL")
    # Re-load with relationships
    ver = (
        db.query(FreightRateVersion)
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
        .filter(FreightRateVersion.id == ver.id)
        .first()
    )
    return {"rate": serialize_rate_version(db, ver, include_audit_meta=True), "warnings": warnings}


@router.get("/{series_id}")
def get_rate_series_detail(
    series_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:read_history")),
):
    versions = (
        db.query(FreightRateVersion)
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
        .filter(FreightRateVersion.series_id == series_id)
        .order_by(FreightRateVersion.version_no.desc())
        .all()
    )
    if not versions:
        raise HTTPException(status_code=404, detail="Rate series not found")
    show_meta = can_view_audit_meta(db, user)
    return {
        "series_id": series_id,
        "version_count": len(versions),
        "versions": [serialize_rate_version(db, v, include_audit_meta=show_meta) for v in versions],
    }


@router.post("/{series_id}/revisions", status_code=201)
def create_rate_revision(
    series_id: str,
    payload: RateReviseIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:revise")),
):
    ver = revise_rate(db, series_id=series_id, payload=payload.model_dump(), actor=user)
    ver = (
        db.query(FreightRateVersion)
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
        .filter(FreightRateVersion.id == ver.id)
        .first()
    )
    return {"rate": serialize_rate_version(db, ver, include_audit_meta=True)}


@router.post("/versions/{version_id}/publish")
def publish_draft_version(
    version_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:revise")),
):
    ver = approve_or_publish_version(db, version_id=version_id, actor=user, action_type="PUBLISH")
    return {"version_id": ver.id, "status": ver.status}


class ArchiveReasonIn(BaseModel):
    reason: str


@router.post("/versions/{version_id}/approve")
def approve_pending_version(
    version_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:approve")),
):
    ver = approve_or_publish_version(db, version_id=version_id, actor=user, action_type="APPROVE")
    return {"version_id": ver.id, "status": ver.status}


@router.post("/versions/{version_id}/archive")
def archive_version(
    version_id: str,
    payload: ArchiveReasonIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:archive")),
):
    ver = archive_rate_version(db, version_id=version_id, actor=user, reason=payload.reason)
    return {"version_id": ver.id, "status": ver.status}
