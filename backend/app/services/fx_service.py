from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import ensure_utc, utc_now
from app.models import Currency, ExchangeRate, FxOverride, FxSyncLog
from app.services.audit import log_event
from app.services.settings_service import get_setting, get_setting_int

SUPPORTED_CCYS = ("USD", "AED", "EUR", "INR")


def _parse_frankfurter_v2_payload(payload: Any) -> List[Dict[str, Any]]:
    """Parse Frankfurter v2 `/v2/rates` array payload into normalized rows."""
    rows: List[Dict[str, Any]] = []
    if isinstance(payload, list):
        for item in payload:
            if not isinstance(item, dict):
                continue
            b = str(item.get("base", "")).upper().strip()
            q = str(item.get("quote", "")).upper().strip()
            d_str = item.get("date")
            r_raw = item.get("rate")
            if not b or not q or not d_str or r_raw is None:
                continue
            rate_val = Decimal(str(r_raw))
            if not rate_val.is_finite() or rate_val <= 0:
                raise ValueError(f"Invalid non-positive FX rate for {b}/{q}: {r_raw}")
            rows.append({
                "base": b,
                "quote": q,
                "date": date.fromisoformat(str(d_str)),
                "rate": rate_val,
                "raw": item,
            })
    elif isinstance(payload, dict) and "rates" in payload:
        # Backward safety if self-hosted instance speaks v1 schema
        b = str(payload.get("base", "")).upper().strip()
        d_str = payload.get("date")
        for q, r_raw in (payload.get("rates") or {}).items():
            rate_val = Decimal(str(r_raw))
            if not rate_val.is_finite() or rate_val <= 0:
                raise ValueError(f"Invalid non-positive FX rate for {b}/{q}: {r_raw}")
            rows.append({
                "base": b,
                "quote": str(q).upper().strip(),
                "date": date.fromisoformat(str(d_str)),
                "rate": rate_val,
                "raw": {"base": b, "quote": q, "date": d_str, "rate": str(r_raw)},
            })
    else:
        raise ValueError("Unexpected FX provider response schema")
    return rows


def sync_exchange_rates(
    db: Session,
    *,
    target_date: Optional[date] = None,
    actor_user_id: Optional[str] = None,
    http_client: Optional[httpx.Client] = None,
) -> Dict[str, Any]:
    settings = get_settings()
    provider = str(get_setting(db, "FX_PROVIDER", "frankfurter_v2"))
    log_row = FxSyncLog(provider=provider, started_at=utc_now(), status="OK", rates_inserted=0)
    db.add(log_row)
    db.flush()

    active_ccys = [c.code for c in db.query(Currency).filter(Currency.is_active.is_(True)).all()]
    if not active_ccys:
        active_ccys = list(SUPPORTED_CCYS)

    inserted = 0
    errors: List[str] = []

    def _fetch_all(client: httpx.Client) -> None:
        nonlocal inserted
        for base in active_ccys:
            quotes = [q for q in active_ccys if q != base]
            if not quotes:
                continue
            params: Dict[str, str] = {"base": base, "quotes": ",".join(quotes)}
            if target_date is not None:
                params["from"] = target_date.isoformat()
                params["to"] = target_date.isoformat()
            url = f"{settings.FRANKFURTER_BASE_URL.rstrip('/')}/rates"
            resp = client.get(url, params=params)
            resp.raise_for_status()
            parsed = _parse_frankfurter_v2_payload(resp.json())
            source_type = "API_BACKFILL" if target_date else "API_SCHEDULED"
            for row in parsed:
                if row["base"] == row["quote"]:
                    continue
                exists = (
                    db.query(ExchangeRate)
                    .filter(
                        ExchangeRate.base_currency_code == row["base"],
                        ExchangeRate.target_currency_code == row["quote"],
                        ExchangeRate.rate_date == row["date"],
                        ExchangeRate.provider == provider,
                        ExchangeRate.source_type == source_type,
                    )
                    .first()
                )
                if not exists:
                    db.add(
                        ExchangeRate(
                            base_currency_code=row["base"],
                            target_currency_code=row["quote"],
                            rate=row["rate"],
                            rate_date=row["date"],
                            provider=provider,
                            source_type=source_type,
                            retrieved_at=utc_now(),
                            raw_metadata=row["raw"],
                        )
                    )
                    inserted += 1

    try:
        if http_client is not None:
            _fetch_all(http_client)
        else:
            with httpx.Client(timeout=settings.FX_HTTP_TIMEOUT_SECONDS) as client:
                _fetch_all(client)
    except Exception as exc:
        errors.append(str(exc))
        log_row.status = "FAILED" if inserted == 0 else "PARTIAL"
        log_row.error_message = "; ".join(errors)[:2000]
    finally:
        log_row.finished_at = utc_now()
        log_row.rates_inserted = inserted
        log_event(
            db,
            action="FX_SYNC",
            entity_type="exchange_rates",
            entity_id=log_row.id,
            actor_user_id=actor_user_id,
            actor_type="USER" if actor_user_id else "SYSTEM_WORKER",
            after_state={"provider": provider, "status": log_row.status, "rates_inserted": inserted, "error": log_row.error_message},
        )
        db.commit()

    return {
        "sync_id": log_row.id,
        "provider": provider,
        "status": log_row.status,
        "rates_inserted": inserted,
        "error": log_row.error_message,
    }


def resolve_fx_rate(
    db: Session,
    base_ccy: str,
    target_ccy: str,
    as_of_date: date,
) -> Optional[Dict[str, Any]]:
    base = base_ccy.upper()
    target = target_ccy.upper()
    if base == target:
        return {
            "base": base,
            "target": target,
            "rate": Decimal("1"),
            "rate_date": as_of_date,
            "source": "IDENTITY",
            "is_override": False,
            "is_stale": False,
            "is_fallback_date": False,
            "retrieved_at": utc_now(),
        }

    stale_hours = get_setting_int(db, "FX_STALE_AFTER_HOURS", 36)
    aed_mode = str(get_setting(db, "FX_AED_USD_MODE", "MARKET_BLENDED"))

    # 1. Check active manual override (highest precedence for effective_date <= as_of_date)
    ov = (
        db.query(FxOverride)
        .filter(
            FxOverride.base_currency_code == base,
            FxOverride.target_currency_code == target,
            FxOverride.effective_date <= as_of_date,
            FxOverride.is_active.is_(True),
        )
        .order_by(FxOverride.effective_date.desc(), FxOverride.created_at.desc())
        .first()
    )

    # 2. Check stored snapshot (exact date or nearest preceding business date)
    snap = (
        db.query(ExchangeRate)
        .filter(
            ExchangeRate.base_currency_code == base,
            ExchangeRate.target_currency_code == target,
            ExchangeRate.rate_date <= as_of_date,
        )
        .order_by(ExchangeRate.rate_date.desc(), ExchangeRate.retrieved_at.desc())
        .first()
    )

    chosen: Optional[Dict[str, Any]] = None
    if ov and (snap is None or ov.effective_date >= snap.rate_date):
        chosen = {
            "base": base,
            "target": target,
            "rate": Decimal(str(ov.override_rate)),
            "rate_date": ov.effective_date,
            "source": "MANUAL_OVERRIDE",
            "is_override": True,
            "override_reason": ov.reason,
            "retrieved_at": ensure_utc(ov.created_at),
        }
    elif snap:
        ret_utc = ensure_utc(snap.retrieved_at) or utc_now()
        is_stale = (utc_now() - ret_utc) > timedelta(hours=stale_hours) and (as_of_date >= (utc_now().date() - timedelta(days=3)))
        chosen = {
            "base": base,
            "target": target,
            "rate": Decimal(str(snap.rate)),
            "rate_date": snap.rate_date,
            "source": snap.provider,
            "is_override": False,
            "is_stale": is_stale,
            "retrieved_at": ret_utc,
        }

    # Optional fixed USD/AED peg mode (OR-19) when no manual override takes priority
    if aed_mode == "FIXED_PEG_3_6725" and (chosen is None or not chosen["is_override"]):
        if base == "USD" and target == "AED":
            chosen = {
                "base": base,
                "target": target,
                "rate": Decimal("3.6725"),
                "rate_date": as_of_date,
                "source": "FIXED_PEG_3_6725",
                "is_override": False,
                "is_stale": False,
                "retrieved_at": utc_now(),
            }
        elif base == "AED" and target == "USD":
            chosen = {
                "base": base,
                "target": target,
                "rate": (Decimal("1") / Decimal("3.6725")).quantize(Decimal("0.00000001")),
                "rate_date": as_of_date,
                "source": "FIXED_PEG_3_6725",
                "is_override": False,
                "is_stale": False,
                "retrieved_at": utc_now(),
            }

    if chosen is None:
        return None

    chosen.setdefault("is_stale", False)
    chosen["is_fallback_date"] = chosen["rate_date"] < as_of_date
    return chosen


def get_fx_status(db: Session) -> Dict[str, Any]:
    from sqlalchemy import func, select
    stale_hours = get_setting_int(db, "FX_STALE_AFTER_HOURS", 36)
    counts = db.execute(
        select(
            select(func.count(ExchangeRate.id)).scalar_subquery().label("snap_cnt"),
            select(func.count(FxOverride.id)).where(FxOverride.is_active.is_(True)).scalar_subquery().label("ov_cnt"),
        )
    ).one()
    latest_snap = db.query(ExchangeRate.rate_date, ExchangeRate.retrieved_at).order_by(ExchangeRate.retrieved_at.desc()).first()
    last_log = db.query(FxSyncLog).order_by(FxSyncLog.started_at.desc()).first()
    is_stale = True
    last_retrieved = None
    latest_rate_date = None
    if latest_snap:
        latest_rate_date = latest_snap[0].isoformat()
        last_retrieved = ensure_utc(latest_snap[1])
        is_stale = (utc_now() - last_retrieved) > timedelta(hours=stale_hours)
    return {
        "provider": str(get_setting(db, "FX_PROVIDER", "frankfurter_v2")),
        "aed_usd_mode": str(get_setting(db, "FX_AED_USD_MODE", "MARKET_BLENDED")),
        "stale_after_hours": stale_hours,
        "snapshot_count": counts.snap_cnt or 0,
        "override_count": counts.ov_cnt or 0,
        "latest_rate_date": latest_rate_date,
        "last_retrieved_at": last_retrieved.isoformat() if last_retrieved else None,
        "is_stale": is_stale,
        "last_sync": {
            "status": last_log.status,
            "started_at": ensure_utc(last_log.started_at).isoformat() if last_log.started_at else None,
            "finished_at": ensure_utc(last_log.finished_at).isoformat() if last_log.finished_at else None,
            "rates_inserted": last_log.rates_inserted,
            "error_message": last_log.error_message,
        } if last_log else None,
    }
