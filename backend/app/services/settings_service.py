import threading
import time
from datetime import date, datetime, time as dt_time, timezone
from typing import Any, Dict
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models import SystemSetting

DEFAULT_SETTINGS = [
    ("BUSINESS_TIMEZONE", "Asia/Dubai", "STRING", "Canonical timezone for today/expiry evaluation (OR-27 [ASSUMED])"),
    ("DEFAULT_ENTRY_CURRENCY", "USD", "STRING", "Default entry currency in rate form (OR-05 [ASSUMED])"),
    ("DEFAULT_WEIGHT_UNIT", "MT", "STRING", "Default container weight unit (OR-03 [ASSUMED])"),
    ("OVERLAP_POLICY", "WARN_ALLOW", "STRING", "Overlapping validity policy: REJECT | WARN_ALLOW | AUTO_CLOSE_PRIOR (OR-11 [ASSUMED])"),
    ("REQUIRE_REVISION_APPROVAL", False, "BOOLEAN", "Require approval step before rate revisions publish (OR-07 [ASSUMED])"),
    ("ENABLE_DRAFT_RATES", True, "BOOLEAN", "Allow Pricing users to save draft rates before publishing (OR-12 [ASSUMED])"),
    ("IMPORT_COMMIT_MODE", "PARTIAL_VALID_ONLY", "STRING", "Bulk import commit mode: PARTIAL_VALID_ONLY | ALL_OR_NOTHING (OR-09 [ASSUMED])"),
    ("GENERAL_EMP_SEE_AUDIT_META", False, "BOOLEAN", "Allow General Employees to see staff names & revision reasons (OR-08, OR-23 [ASSUMED])"),
    ("DEFAULT_AS_OF_MODE", "VALIDITY_WINDOW", "STRING", "Default historical query mode: VALIDITY_WINDOW | TRANSACTION_TIME (OR-17 [ASSUMED])"),
    ("FX_PROVIDER", "frankfurter_v2", "STRING", "Active external FX API provider (OR-10)"),
    ("FX_AED_USD_MODE", "MARKET_BLENDED", "STRING", "USD/AED handling: MARKET_BLENDED | FIXED_PEG_3_6725 (OR-19 [ASSUMED])"),
    ("FX_STALE_AFTER_HOURS", 36, "INTEGER", "Mark FX snapshot stale after this many hours (OR-22 [ASSUMED])"),
    ("MONEY_DISPLAY_DECIMALS", 2, "INTEGER", "Decimal places displayed for money values (OR-20 [ASSUMED])"),
    ("FX_RATE_DISPLAY_DECIMALS", 6, "INTEGER", "Decimal places displayed for FX rates (OR-20 [ASSUMED])"),
    ("EXPIRING_SOON_DAYS", 7, "INTEGER", "Window in days for dashboard upcoming expiries"),
]

_CACHE_TTL_SECONDS = 60.0
_cache_lock = threading.Lock()
_cache_data: Dict[str, Any] = {}
_cache_expires_at: float = 0.0
_cache_db_bind: Any = None


def invalidate_settings_cache() -> None:
    global _cache_data, _cache_expires_at, _cache_db_bind
    with _cache_lock:
        _cache_data = {}
        _cache_expires_at = 0.0
        _cache_db_bind = None


def _load_all_settings(db: Session) -> Dict[str, Any]:
    global _cache_data, _cache_expires_at, _cache_db_bind
    now = time.monotonic()
    bind = db.get_bind()
    with _cache_lock:
        if _cache_data and _cache_db_bind is bind and now < _cache_expires_at:
            return _cache_data
    rows = db.query(SystemSetting.key, SystemSetting.value).all()
    loaded = {k: v for k, v in rows}
    with _cache_lock:
        _cache_data = loaded
        _cache_db_bind = bind
        _cache_expires_at = now + _CACHE_TTL_SECONDS
    return loaded


def get_setting(db: Session, key: str, default: Any = None) -> Any:
    return _load_all_settings(db).get(key, default)


def get_setting_bool(db: Session, key: str, default: bool = False) -> bool:
    val = get_setting(db, key, default)
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        return val.lower() in ("true", "1", "yes")
    return bool(val)


def get_setting_int(db: Session, key: str, default: int = 0) -> int:
    val = get_setting(db, key, default)
    try:
        return int(val)
    except (TypeError, ValueError):
        return default


def get_business_tz(db: Session) -> ZoneInfo:
    tz_name = str(get_setting(db, "BUSINESS_TIMEZONE", "Asia/Dubai"))
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return ZoneInfo("UTC")


def business_today(db: Session) -> date:
    return datetime.now(get_business_tz(db)).date()


def end_of_business_day_utc(db: Session, d: date) -> datetime:
    tz = get_business_tz(db)
    local_dt = datetime.combine(d, dt_time(23, 59, 59, 999999), tzinfo=tz)
    return local_dt.astimezone(timezone.utc)
