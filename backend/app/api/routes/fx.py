import secrets
from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.database import ensure_utc, get_db
from app.core.permissions import require_permission
from app.models import Currency, ExchangeRate, FxOverride, User
from app.services.audit import log_event
from app.services.fx_service import get_fx_status, resolve_fx_rate, sync_exchange_rates
from app.services.settings_service import business_today

router = APIRouter(prefix="/fx", tags=["Multi-Currency & FX"])


class FxOverrideCreate(BaseModel):
    base_currency_code: str
    target_currency_code: str
    effective_date: date
    override_rate: Decimal
    reason: str


@router.get("/latest")
def get_latest_fx(
    base: str = "USD",
    as_of_date: Optional[date] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("fx:read")),
):
    ref_date = as_of_date or business_today(db)
    base_c = base.upper()
    targets = [c.code for c in db.query(Currency).filter(Currency.is_active.is_(True)).all() if c.code != base_c]
    pairs = []
    for t in targets:
        res = resolve_fx_rate(db, base_c, t, ref_date)
        if res:
            pairs.append({
                "base": res["base"],
                "target": res["target"],
                "rate": str(res["rate"]),
                "rate_date": res["rate_date"].isoformat(),
                "source": res["source"],
                "is_override": res["is_override"],
                "is_stale": res["is_stale"],
                "is_fallback_date": res["is_fallback_date"],
            })
    return {"base": base_c, "as_of_date": ref_date.isoformat(), "status": get_fx_status(db), "pairs": pairs}


@router.get("/snapshots")
def list_fx_snapshots(
    base: Optional[str] = None,
    target: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("fx:read")),
):
    q = db.query(ExchangeRate)
    if base:
        q = q.filter(ExchangeRate.base_currency_code == base.upper())
    if target:
        q = q.filter(ExchangeRate.target_currency_code == target.upper())
    rows = q.order_by(ExchangeRate.rate_date.desc(), ExchangeRate.retrieved_at.desc()).limit(min(limit, 500)).all()
    return {
        "items": [
            {
                "id": r.id,
                "base": r.base_currency_code,
                "target": r.target_currency_code,
                "rate": str(r.rate),
                "rate_date": r.rate_date.isoformat(),
                "provider": r.provider,
                "source_type": r.source_type,
                "retrieved_at": ensure_utc(r.retrieved_at).isoformat() if r.retrieved_at else None,
            }
            for r in rows
        ]
    }


@router.post("/sync")
def trigger_fx_sync(
    target_date: Optional[date] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("fx:sync_trigger")),
):
    return sync_exchange_rates(db, target_date=target_date, actor_user_id=user.id)


@router.post("/internal-sync")
def internal_cron_fx_sync(
    x_cron_secret: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    configured = get_settings().INTERNAL_CRON_SECRET
    if not configured or not x_cron_secret or not secrets.compare_digest(x_cron_secret, configured):
        raise HTTPException(status_code=403, detail="Forbidden")
    return sync_exchange_rates(db, actor_user_id=None)


@router.get("/overrides")
def list_fx_overrides(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("fx:read")),
):
    rows = db.query(FxOverride).options(joinedload(FxOverride.creator)).order_by(FxOverride.created_at.desc()).limit(100).all()
    return {
        "items": [
            {
                "id": o.id,
                "base": o.base_currency_code,
                "target": o.target_currency_code,
                "effective_date": o.effective_date.isoformat(),
                "override_rate": str(o.override_rate),
                "reason": o.reason,
                "is_active": o.is_active,
                "created_by": o.creator.full_name if o.creator else o.created_by,
                "created_at": ensure_utc(o.created_at).isoformat() if o.created_at else None,
            }
            for o in rows
        ]
    }


@router.post("/overrides", status_code=201)
def create_fx_override(
    payload: FxOverrideCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("fx:override")),
):
    base = payload.base_currency_code.upper()
    target = payload.target_currency_code.upper()
    if base == target:
        raise HTTPException(status_code=400, detail="Base and target currency cannot match")
    if payload.override_rate <= 0:
        raise HTTPException(status_code=400, detail="Override rate must be positive")
    if not payload.reason.strip():
        raise HTTPException(status_code=400, detail="Override reason is mandatory")

    prior_snap = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.base_currency_code == base, ExchangeRate.target_currency_code == target, ExchangeRate.rate_date <= payload.effective_date)
        .order_by(ExchangeRate.rate_date.desc())
        .first()
    )
    ov = FxOverride(
        base_currency_code=base,
        target_currency_code=target,
        effective_date=payload.effective_date,
        override_rate=payload.override_rate,
        previous_snapshot_id=prior_snap.id if prior_snap else None,
        reason=payload.reason.strip(),
        is_active=True,
        created_by=user.id,
    )
    db.add(ov)
    db.flush()
    log_event(
        db,
        action="FX_OVERRIDE",
        entity_type="fx_overrides",
        entity_id=ov.id,
        actor_user_id=user.id,
        before_state={"previous_rate": str(prior_snap.rate) if prior_snap else None},
        after_state={"base": base, "target": target, "effective_date": payload.effective_date.isoformat(), "override_rate": str(payload.override_rate)},
        reason=payload.reason.strip(),
    )
    db.commit()
    return {"id": ov.id, "base": base, "target": target, "override_rate": str(ov.override_rate), "effective_date": ov.effective_date.isoformat()}
