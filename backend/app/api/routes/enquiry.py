from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import can_view_audit_meta, require_permission
from app.models import Port, User
from app.services.rate_service import query_rates_as_of, serialize_rate_version
from app.services.settings_service import business_today

router = APIRouter(prefix="/enquiry", tags=["Enquiry & Comparison"])


class CompareRequest(BaseModel):
    pol_id: str
    pod_id: str
    equipment_type_id: Optional[str] = None
    commodity_id: Optional[str] = None
    rate_category_id: Optional[str] = None
    carrier_ids: Optional[List[str]] = None
    target_currency: Optional[str] = None
    dates: Optional[List[date]] = None
    as_of_mode: Optional[str] = None


@router.get("/search")
def port_to_port_enquiry(
    pol_id: str = Query(...),
    pod_id: str = Query(...),
    equipment_type_id: Optional[str] = None,
    commodity_id: Optional[str] = None,
    rate_category_id: Optional[str] = None,
    carrier_id: Optional[str] = None,
    currency_code: Optional[str] = None,
    enquiry_date: Optional[date] = None,
    as_of_mode: Optional[str] = None,
    target_currency: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:read_current")),
):
    pol = db.query(Port).filter(Port.id == pol_id).first()
    pod = db.query(Port).filter(Port.id == pod_id).first()
    if not pol or not pod:
        raise HTTPException(status_code=404, detail="POL or POD not found")
    ref_date = enquiry_date or business_today(db)

    rows = query_rates_as_of(
        db,
        pol_id=pol_id,
        pod_id=pod_id,
        carrier_id=carrier_id,
        equipment_type_id=equipment_type_id,
        commodity_id=commodity_id,
        rate_category_id=rate_category_id,
        currency_code=currency_code,
        enquiry_date=ref_date,
        as_of_mode=as_of_mode,
    )
    show_meta = can_view_audit_meta(db, user)
    items = [
        serialize_rate_version(
            db, v, include_audit_meta=show_meta, target_currency=target_currency, fx_date=ref_date, today=business_today(db)
        )
        for v in rows
    ]
    return {
        "pol": {"id": pol.id, "name": pol.name, "country": pol.country, "unlocode": pol.unlocode},
        "pod": {"id": pod.id, "name": pod.name, "country": pod.country, "unlocode": pod.unlocode},
        "enquiry_date": ref_date.isoformat(),
        "as_of_mode": as_of_mode or "DEFAULT",
        "target_currency": target_currency.upper() if target_currency else None,
        "count": len(items),
        "items": items,
    }


@router.post("/compare")
def compare_carriers(
    payload: CompareRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:read_history")),
):
    pol = db.query(Port).filter(Port.id == payload.pol_id).first()
    pod = db.query(Port).filter(Port.id == payload.pod_id).first()
    if not pol or not pod:
        raise HTTPException(status_code=404, detail="POL or POD not found")

    today = business_today(db)
    target_dates = payload.dates if payload.dates else [today]
    show_meta = can_view_audit_meta(db, user)

    snapshots = []
    for d in target_dates:
        rows = query_rates_as_of(
            db,
            pol_id=payload.pol_id,
            pod_id=payload.pod_id,
            equipment_type_id=payload.equipment_type_id,
            commodity_id=payload.commodity_id,
            rate_category_id=payload.rate_category_id,
            enquiry_date=d,
            as_of_mode=payload.as_of_mode,
        )
        if payload.carrier_ids:
            allowed = set(payload.carrier_ids)
            rows = [r for r in rows if r.series.carrier_id in allowed]
        items = [
            serialize_rate_version(
                db, v, include_audit_meta=show_meta, target_currency=payload.target_currency, fx_date=d, today=today
            )
            for v in rows
        ]
        snapshots.append({
            "date": d.isoformat(),
            "count": len(items),
            "has_stale_fx": any(it.get("has_stale_fx") for it in items),
            "items": items,
        })

    return {
        "pol": {"id": pol.id, "name": pol.name, "country": pol.country},
        "pod": {"id": pod.id, "name": pod.name, "country": pod.country},
        "target_currency": payload.target_currency.upper() if payload.target_currency else None,
        "snapshots": snapshots,
    }
