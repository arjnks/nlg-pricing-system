from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import ensure_utc, get_db
from app.core.permissions import get_current_user, get_effective_permissions
from app.models import (
    AuditLog,
    Carrier,
    FreightRateSeries,
    FreightRateVersion,
    ImportBatch,
    Port,
    User,
)
from app.services.fx_service import get_fx_status
from app.services.settings_service import business_today, get_setting_int

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary")
def dashboard_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    perms = get_effective_permissions(db, user.id)
    today = business_today(db)
    soon_days = get_setting_int(db, "EXPIRING_SOON_DAYS", 7)
    soon_cutoff = today + timedelta(days=soon_days)

    total_carriers = db.query(Carrier).filter(Carrier.is_active.is_(True)).count()
    total_ports = db.query(Port).filter(Port.is_active.is_(True)).count()

    active_rates_count = (
        db.query(FreightRateVersion)
        .filter(
            FreightRateVersion.status == "PUBLISHED",
            FreightRateVersion.effective_date <= today,
            FreightRateVersion.expiry_date >= today,
        )
        .count()
    )
    available_routes_count = (
        db.query(func.count(func.distinct(FreightRateSeries.pol_id + "|" + FreightRateSeries.pod_id)))
        .join(FreightRateVersion, FreightRateVersion.series_id == FreightRateSeries.id)
        .filter(
            FreightRateVersion.status == "PUBLISHED",
            FreightRateVersion.effective_date <= today,
            FreightRateVersion.expiry_date >= today,
        )
        .scalar()
        or 0
    )

    resp = {
        "business_date": today.isoformat(),
        "total_carriers": total_carriers,
        "total_ports": total_ports,
        "unverified_carriers": db.query(Carrier).filter(Carrier.is_verified.is_(False), Carrier.is_active.is_(True)).count(),
        "unverified_ports": db.query(Port).filter(Port.is_verified.is_(False), Port.is_active.is_(True)).count(),
        "current_active_rates": active_rates_count,
        "available_routes": available_routes_count,
        "fx_status": get_fx_status(db),
    }

    if "dashboard:view_pricing_ops" in perms or "dashboard:view_admin_ops" in perms:
        resp["expiring_soon_days"] = soon_days
        resp["upcoming_expiries_count"] = (
            db.query(FreightRateVersion)
            .filter(
                FreightRateVersion.status == "PUBLISHED",
                FreightRateVersion.expiry_date >= today,
                FreightRateVersion.expiry_date <= soon_cutoff,
            )
            .count()
        )
        resp["expired_rates_count"] = (
            db.query(FreightRateVersion)
            .filter(
                FreightRateVersion.status == "PUBLISHED",
                FreightRateVersion.expiry_date < today,
            )
            .count()
        )
        resp["recent_updates_count"] = (
            db.query(FreightRateVersion)
            .filter(FreightRateVersion.entry_date >= (today - timedelta(days=7)))
            .count()
        )
        resp["recent_imports"] = [
            {
                "id": b.id,
                "filename": b.original_filename,
                "status": b.status,
                "total_rows": b.total_rows,
                "success_rows": b.success_rows,
                "failed_rows": b.failed_rows,
                "uploaded_at": ensure_utc(b.uploaded_at).isoformat() if b.uploaded_at else None,
            }
            for b in db.query(ImportBatch).order_by(ImportBatch.uploaded_at.desc()).limit(5).all()
        ]
        resp["import_failures_count"] = (
            db.query(ImportBatch)
            .filter(ImportBatch.status.in_(["FAILED", "PARTIALLY_IMPORTED"]))
            .count()
        )

    if "dashboard:view_pricing_ops" in perms:
        soon_rows = (
            db.query(FreightRateVersion)
            .options(
                joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.carrier),
                joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.pol),
                joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.pod),
                joinedload(FreightRateVersion.series).joinedload(FreightRateSeries.equipment_type),
            )
            .filter(
                FreightRateVersion.status == "PUBLISHED",
                FreightRateVersion.expiry_date >= today,
                FreightRateVersion.expiry_date <= soon_cutoff,
            )
            .order_by(FreightRateVersion.expiry_date.asc())
            .limit(8)
            .all()
        )
        resp["upcoming_expiries"] = [
            {
                "version_id": v.id,
                "series_id": v.series_id,
                "carrier": v.series.carrier.name,
                "route": f"{v.series.pol.name} -> {v.series.pod.name}",
                "equipment": v.series.equipment_type.display_name,
                "expiry_date": v.expiry_date.isoformat(),
                "currency": v.primary_currency_code,
            }
            for v in soon_rows
        ]

    if "dashboard:view_admin_ops" in perms:
        logs = (
            db.query(AuditLog)
            .options(joinedload(AuditLog.actor))
            .order_by(AuditLog.occurred_at.desc())
            .limit(10)
            .all()
        )
        resp["recent_activity"] = [
            {
                "id": l.id,
                "occurred_at": ensure_utc(l.occurred_at).isoformat() if l.occurred_at else None,
                "action": l.action,
                "entity_type": l.entity_type,
                "actor": l.actor.full_name if l.actor else l.actor_type,
            }
            for l in logs
        ]

    return resp
