from typing import Set
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models import Permission, RolePermission, User, UserPermission, UserRole

bearer_scheme = HTTPBearer(auto_error=False)

# Complete permission catalog
PERMISSION_CATALOG = [
    ("dashboard:view_basic", "dashboard", "View basic carrier, port, and rate summary KPIs"),
    ("dashboard:view_pricing_ops", "dashboard", "View recent rate updates, expiries, and import status"),
    ("dashboard:view_admin_ops", "dashboard", "View admin operational KPIs and FX sync health"),
    ("master:read", "masters", "Read carriers, ports, equipment, charges, commodities, categories, currencies"),
    ("master:write", "masters", "Create, edit, activate/deactivate master data and aliases"),
    ("rate:read_current", "rates", "View current active freight rates and run POL-POD enquiries"),
    ("rate:read_history", "rates", "View historical and expired freight rates and comparisons"),
    ("rate:read_audit_meta", "rates", "View staff names and revision reasons on rate history"),
    ("rate:create", "rates", "Enter new freight rates manually"),
    ("rate:revise", "rates", "Submit linked revisions to existing freight rates"),
    ("rate:approve", "rates", "Approve pending rate revisions when approval workflow is enabled"),
    ("rate:archive", "rates", "Archive (soft-delete) erroneous rate versions with mandatory reason and audit log"),
    ("rate:import", "imports", "Upload, preview, and confirm bulk Excel freight rate imports"),
    ("import_profile:manage", "imports", "Create and edit reusable carrier Excel mapping profiles"),
    ("export:excel", "exports", "Export internal Excel (.xlsx) comparison reports"),
    ("export:pdf", "exports", "Export internal PDF (.pdf) comparison reports"),
    ("fx:read", "fx", "Read exchange rate snapshots and conversion metadata"),
    ("fx:sync_trigger", "fx", "Manually trigger external FX rate sync"),
    ("fx:override", "fx", "Apply audited manual exchange rate overrides"),
    ("user:manage", "admin", "Create, edit, deactivate users and assign roles/permissions"),
    ("role:manage", "admin", "Manage roles and role permission bundles"),
    ("audit:read", "admin", "Inspect append-only audit logs"),
    ("settings:manage", "admin", "Update configurable system settings"),
]

# IMPORTANT: Pricing role intentionally does NOT receive `rate:import` automatically!
ROLE_DEFAULT_PERMISSIONS = {
    "ADMIN": [p[0] for p in PERMISSION_CATALOG],
    "PRICING": [
        "dashboard:view_basic",
        "dashboard:view_pricing_ops",
        "master:read",
        "rate:read_current",
        "rate:read_history",
        "rate:read_audit_meta",
        "rate:create",
        "rate:revise",
        "export:excel",
        "export:pdf",
        "fx:read",
    ],
    "GENERAL": [
        "dashboard:view_basic",
        "master:read",
        "rate:read_current",
        "rate:read_history",
        "export:excel",
        "export:pdf",
        "fx:read",
    ],
}


def get_user_role_codes(db: Session, user_id: str) -> Set[str]:
    from app.models import Role
    role_rows = (
        db.query(Role.code)
        .join(UserRole, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == user_id, Role.is_active.is_(True))
        .all()
    )
    return {r[0] for r in role_rows}


def get_effective_permissions(db: Session, user_id: str) -> Set[str]:
    """Compute effective permissions in a single SQL query (cached on db.info for the current request)."""
    cache_key = f"_perms:{user_id}"
    cached = db.info.get(cache_key)
    if cached is not None:
        return cached

    from sqlalchemy import literal, union_all
    from app.models import Role

    role_q = (
        db.query(Permission.code.label("code"), literal("ROLE").label("src"))
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(Role, Role.id == RolePermission.role_id)
        .join(UserRole, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == user_id, Role.is_active.is_(True))
    )
    ov_q = (
        db.query(Permission.code.label("code"), UserPermission.effect.label("src"))
        .join(UserPermission, UserPermission.permission_id == Permission.id)
        .filter(UserPermission.user_id == user_id)
    )
    rows = db.execute(union_all(role_q.statement, ov_q.statement)).all()

    effective: Set[str] = {code for code, src in rows if src == "ROLE"}
    for code, src in rows:
        if src == "ALLOW":
            effective.add(code)
        elif src == "DENY":
            effective.discard(code)
    db.info[cache_key] = effective
    return effective


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not creds or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload = decode_access_token(creds.credentials)
        if payload.get("type") != "access":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Access token expired")
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account inactive or not found")
    return user


def require_permission(permission_code: str):
    def _dependency(
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        perms = get_effective_permissions(db, user.id)
        if permission_code not in perms:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: missing '{permission_code}'",
            )
        return user

    return _dependency


def can_view_audit_meta(db: Session, user: User) -> bool:
    from app.services.settings_service import get_setting_bool
    perms = get_effective_permissions(db, user.id)
    if "rate:read_audit_meta" in perms:
        return True
    return get_setting_bool(db, "GENERAL_EMP_SEE_AUDIT_META", False)
