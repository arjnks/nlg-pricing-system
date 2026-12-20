from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.database import ensure_utc, get_db, utc_now
from app.core.permissions import get_effective_permissions, get_user_role_codes, require_permission
from app.core.security import hash_password
from app.models import AuditLog, Permission, RefreshToken, Role, SystemSetting, User, UserPermission, UserRole
from app.services.audit import log_event
from app.services.settings_service import invalidate_settings_cache

router = APIRouter(prefix="/admin", tags=["Admin & Audit"])


class UserCreateIn(BaseModel):
    email: str
    full_name: str
    password: str
    employee_code: Optional[str] = None
    department: Optional[str] = None
    role_code: str = "GENERAL"
    grant_bulk_import: bool = False


class UserUpdateIn(BaseModel):
    full_name: Optional[str] = None
    department: Optional[str] = None
    is_active: Optional[bool] = None
    role_code: Optional[str] = None


class PermissionOverrideIn(BaseModel):
    permission_code: str
    effect: str  # ALLOW | DENY | CLEAR
    reason: Optional[str] = None


class SettingUpdateIn(BaseModel):
    value: Any


@router.get("/users")
def list_users(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("user:manage")),
):
    users = db.query(User).order_by(User.full_name.asc()).all()
    return {
        "items": [
            {
                "id": u.id,
                "employee_code": u.employee_code,
                "email": u.email,
                "full_name": u.full_name,
                "department": u.department,
                "auth_provider": u.auth_provider,
                "is_active": u.is_active,
                "roles": sorted(get_user_role_codes(db, u.id)),
                "permissions": sorted(get_effective_permissions(db, u.id)),
                "has_bulk_import": "rate:import" in get_effective_permissions(db, u.id),
                "last_login_at": ensure_utc(u.last_login_at).isoformat() if u.last_login_at else None,
            }
            for u in users
        ]
    }


@router.post("/users", status_code=201)
def create_user(
    payload: UserCreateIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permission("user:manage")),
):
    em = payload.email.strip().lower()
    if db.query(User).filter(User.email == em).first():
        raise HTTPException(status_code=409, detail="Email already registered")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    role = db.query(Role).filter(Role.code == payload.role_code.upper()).first()
    if not role:
        raise HTTPException(status_code=400, detail=f"Unknown role: {payload.role_code}")

    new_u = User(
        email=em,
        full_name=payload.full_name.strip(),
        employee_code=payload.employee_code,
        department=payload.department,
        auth_provider="LOCAL",
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(new_u)
    db.flush()
    db.add(UserRole(user_id=new_u.id, role_id=role.id, assigned_by=admin.id))
    if payload.grant_bulk_import:
        imp_p = db.query(Permission).filter(Permission.code == "rate:import").first()
        if imp_p:
            db.add(UserPermission(user_id=new_u.id, permission_id=imp_p.id, effect="ALLOW", reason="Granted on creation", granted_by=admin.id))

    log_event(db, action="USER_CREATE", entity_type="users", entity_id=new_u.id, actor_user_id=admin.id, after_state={"email": em, "role": role.code, "bulk_import": payload.grant_bulk_import})
    db.commit()
    return {"id": new_u.id, "email": new_u.email, "role": role.code}


@router.patch("/users/{target_user_id}")
def update_user(
    target_user_id: str,
    payload: UserUpdateIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permission("user:manage")),
):
    u = db.query(User).filter(User.id == target_user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    before = {"full_name": u.full_name, "department": u.department, "is_active": u.is_active, "roles": sorted(get_user_role_codes(db, u.id))}
    if payload.full_name is not None:
        u.full_name = payload.full_name.strip()
    if payload.department is not None:
        u.department = payload.department
    if payload.is_active is not None:
        if payload.is_active is False and u.id == admin.id:
            raise HTTPException(status_code=400, detail="Administrators cannot disable their own account")
        u.is_active = payload.is_active
        if not payload.is_active:
            db.query(RefreshToken).filter(RefreshToken.user_id == u.id, RefreshToken.revoked_at.is_(None)).update({"revoked_at": utc_now()})
    if payload.role_code is not None:
        role = db.query(Role).filter(Role.code == payload.role_code.upper()).first()
        if not role:
            raise HTTPException(status_code=400, detail="Unknown role")
        db.query(UserRole).filter(UserRole.user_id == u.id).delete()
        db.add(UserRole(user_id=u.id, role_id=role.id, assigned_by=admin.id))
    log_event(db, action="USER_UPDATE", entity_type="users", entity_id=u.id, actor_user_id=admin.id, before_state=before, after_state={"is_active": u.is_active, "role_code": payload.role_code})
    db.commit()
    return {"id": u.id, "is_active": u.is_active}


@router.put("/users/{target_user_id}/permissions")
def set_user_permission_override(
    target_user_id: str,
    payload: PermissionOverrideIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permission("user:manage")),
):
    u = db.query(User).filter(User.id == target_user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    p = db.query(Permission).filter(Permission.code == payload.permission_code).first()
    if not p:
        raise HTTPException(status_code=404, detail=f"Unknown permission: {payload.permission_code}")
    eff = payload.effect.upper()
    if eff not in ("ALLOW", "DENY", "CLEAR"):
        raise HTTPException(status_code=400, detail="effect must be ALLOW, DENY, or CLEAR")

    existing = db.query(UserPermission).filter(UserPermission.user_id == u.id, UserPermission.permission_id == p.id).first()
    if eff == "CLEAR":
        if existing:
            db.delete(existing)
    elif existing:
        existing.effect = eff
        existing.reason = payload.reason
        existing.granted_by = admin.id
    else:
        db.add(UserPermission(user_id=u.id, permission_id=p.id, effect=eff, reason=payload.reason, granted_by=admin.id))

    log_event(db, action="PERMISSION_CHANGE", entity_type="user_permissions", entity_id=u.id, actor_user_id=admin.id, after_state={"permission": payload.permission_code, "effect": eff}, reason=payload.reason)
    db.commit()
    return {"user_id": u.id, "permissions": sorted(get_effective_permissions(db, u.id))}


@router.get("/roles")
def list_roles(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("user:manage")),
):
    roles = db.query(Role).options(joinedload(Role.permission_links)).order_by(Role.code.asc()).all()
    perms = {p.id: p.code for p in db.query(Permission).all()}
    return {
        "roles": [
            {
                "id": r.id,
                "code": r.code,
                "name": r.name,
                "description": r.description,
                "permissions": sorted(perms[pl.permission_id] for pl in r.permission_links if pl.permission_id in perms),
            }
            for r in roles
        ],
        "all_permissions": [
            {"code": p.code, "module": p.module, "description": p.description}
            for p in db.query(Permission).order_by(Permission.module, Permission.code).all()
        ],
    }


@router.get("/audit-logs")
def list_audit_logs(
    action: Optional[str] = None,
    entity_type: Optional[str] = None,
    limit: int = Query(default=100, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("audit:read")),
):
    q = db.query(AuditLog).options(joinedload(AuditLog.actor))
    if action:
        q = q.filter(AuditLog.action.ilike(f"%{action.strip()}%"))
    if entity_type:
        q = q.filter(AuditLog.entity_type == entity_type.strip())
    rows = q.order_by(AuditLog.occurred_at.desc()).limit(limit).all()
    return {
        "items": [
            {
                "id": r.id,
                "occurred_at": ensure_utc(r.occurred_at).isoformat() if r.occurred_at else None,
                "actor": r.actor.full_name if r.actor else r.actor_type,
                "actor_email": r.actor.email if r.actor else None,
                "action": r.action,
                "entity_type": r.entity_type,
                "entity_id": r.entity_id,
                "before_state": r.before_state,
                "after_state": r.after_state,
                "reason": r.reason,
                "ip_address": r.ip_address,
            }
            for r in rows
        ]
    }


@router.get("/settings")
def list_settings(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("settings:manage")),
):
    rows = db.query(SystemSetting).order_by(SystemSetting.key.asc()).all()
    return {
        "items": [
            {
                "key": s.key,
                "value": s.value,
                "value_type": s.value_type,
                "description": s.description,
                "updated_at": ensure_utc(s.updated_at).isoformat() if s.updated_at else None,
            }
            for s in rows
        ]
    }


@router.patch("/settings/{key}")
def update_setting(
    key: str,
    payload: SettingUpdateIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permission("settings:manage")),
):
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Setting not found: {key}")
    before = {"value": row.value}
    row.value = payload.value
    row.updated_by = admin.id
    log_event(db, action="SETTING_UPDATE", entity_type="system_settings", entity_id=key, actor_user_id=admin.id, before_state=before, after_state={"value": payload.value})
    db.commit()
    invalidate_settings_cache()
    return {"key": row.key, "value": row.value}
