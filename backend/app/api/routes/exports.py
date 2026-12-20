from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import can_view_audit_meta, require_permission
from app.models import EquipmentType, Port, User
from app.services.audit import log_event
from app.services.export_service import build_comparison_excel, build_comparison_pdf
from app.services.rate_service import query_rates_as_of, serialize_rate_version
from app.services.settings_service import business_today

router = APIRouter(prefix="/exports", tags=["Exports"])


class ExportComparisonRequest(BaseModel):
    pol_id: str
    pod_id: str
    equipment_type_id: Optional[str] = None
    commodity_id: Optional[str] = None
    rate_category_id: Optional[str] = None
    carrier_ids: Optional[List[str]] = None
    comparison_date: Optional[date] = None
    target_currency: Optional[str] = None
    as_of_mode: Optional[str] = None


def _prepare_export_context(db: Session, payload: ExportComparisonRequest, user: User):
    pol = db.query(Port).filter(Port.id == payload.pol_id).first()
    pod = db.query(Port).filter(Port.id == payload.pod_id).first()
    if not pol or not pod:
        raise HTTPException(status_code=404, detail="POL or POD not found")
    eq_label = "All Equipment Types"
    if payload.equipment_type_id:
        eq = db.query(EquipmentType).filter(EquipmentType.id == payload.equipment_type_id).first()
        if eq:
            eq_label = eq.display_name
    comp_date = payload.comparison_date or business_today(db)
    rows = query_rates_as_of(
        db,
        pol_id=payload.pol_id,
        pod_id=payload.pod_id,
        equipment_type_id=payload.equipment_type_id,
        commodity_id=payload.commodity_id,
        rate_category_id=payload.rate_category_id,
        enquiry_date=comp_date,
        as_of_mode=payload.as_of_mode,
    )
    if payload.carrier_ids:
        allowed = set(payload.carrier_ids)
        rows = [r for r in rows if r.series.carrier_id in allowed]
    show_meta = can_view_audit_meta(db, user)
    items = [
        serialize_rate_version(
            db, v, include_audit_meta=show_meta, target_currency=payload.target_currency, fx_date=comp_date, today=business_today(db)
        )
        for v in rows
    ]
    return {
        "items": items,
        "pol_label": f"{pol.name}, {pol.country}",
        "pod_label": f"{pod.name}, {pod.country}",
        "equipment_label": eq_label,
        "comparison_date": comp_date.isoformat(),
        "target_currency": payload.target_currency.upper() if payload.target_currency else None,
        "include_audit_meta": show_meta,
    }


@router.post("/comparison/xlsx")
def export_comparison_xlsx(
    payload: ExportComparisonRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("export:excel")),
):
    ctx = _prepare_export_context(db, payload, user)
    content = build_comparison_excel(**ctx)
    log_event(db, action="EXPORT_EXCEL", entity_type="comparison_report", actor_user_id=user.id, after_state={"pol": ctx["pol_label"], "pod": ctx["pod_label"], "count": len(ctx["items"])})
    db.commit()
    fname = f"NLG_Comparison_{ctx['comparison_date']}.xlsx"
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.post("/comparison/pdf")
def export_comparison_pdf(
    payload: ExportComparisonRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("export:pdf")),
):
    ctx = _prepare_export_context(db, payload, user)
    content = build_comparison_pdf(**ctx)
    log_event(db, action="EXPORT_PDF", entity_type="comparison_report", actor_user_id=user.id, after_state={"pol": ctx["pol_label"], "pod": ctx["pod_label"], "count": len(ctx["items"])})
    db.commit()
    fname = f"NLG_Comparison_{ctx['comparison_date']}.pdf"
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
