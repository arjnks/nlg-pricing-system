from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import ensure_utc, get_db, utc_now
from app.core.permissions import get_current_user, get_effective_permissions, get_user_role_codes
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models import RefreshToken, User
from app.services.audit import log_event

router = APIRouter(prefix="/auth", tags=["Auth"])


class LoginRequest(BaseModel):
    email: str
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def _user_profile(db: Session, user: User) -> dict:
    return {
        "id": user.id,
        "employee_code": user.employee_code,
        "email": user.email,
        "full_name": user.full_name,
        "department": user.department,
        "roles": sorted(get_user_role_codes(db, user.id)),
        "permissions": sorted(get_effective_permissions(db, user.id)),
        "last_login_at": ensure_utc(user.last_login_at).isoformat() if user.last_login_at else None,
    }


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    settings = get_settings()
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    ip = request.client.host if request.client else None

    if not user or not user.is_active or not verify_password(payload.password, user.password_hash or ""):
        log_event(
            db,
            action="LOGIN_FAILED",
            entity_type="users",
            entity_id=user.id if user else None,
            actor_user_id=user.id if user else None,
            actor_type="USER",
            after_state={"email": email},
            ip_address=ip,
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    now = utc_now()
    user.last_login_at = now

    raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            user_agent=request.headers.get("user-agent"),
            ip_address=ip,
        )
    )
    log_event(db, action="LOGIN_SUCCESS", entity_type="users", entity_id=user.id, actor_user_id=user.id, ip_address=ip)
    db.commit()

    response.set_cookie(
        key="nlg_refresh_token",
        value=raw_refresh,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/api/v1/auth",
    )
    access_token = create_access_token(user.id)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": _user_profile(db, user),
    }


@router.post("/refresh")
def refresh_session(
    request: Request,
    response: Response,
    nlg_refresh_token: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db),
):
    if not nlg_refresh_token:
        raise HTTPException(status_code=401, detail="Missing refresh token")
    settings = get_settings()
    token_row = db.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(nlg_refresh_token)).first()
    if not token_row or token_row.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Invalid or revoked refresh token")
    exp = ensure_utc(token_row.expires_at)
    if exp and exp < utc_now():
        raise HTTPException(status_code=401, detail="Refresh token expired")

    user = db.query(User).filter(User.id == token_row.user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=401, detail="Account inactive")

    # Rotate refresh token
    token_row.revoked_at = utc_now()
    new_raw = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(new_raw),
            expires_at=utc_now() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            user_agent=request.headers.get("user-agent"),
            ip_address=request.client.host if request.client else None,
        )
    )
    db.commit()

    response.set_cookie(
        key="nlg_refresh_token",
        value=new_raw,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/api/v1/auth",
    )
    return {
        "access_token": create_access_token(user.id),
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": _user_profile(db, user),
    }


@router.post("/logout")
def logout(
    response: Response,
    nlg_refresh_token: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db),
):
    if nlg_refresh_token:
        token_row = db.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(nlg_refresh_token)).first()
        if token_row and token_row.revoked_at is None:
            token_row.revoked_at = utc_now()
            log_event(db, action="LOGOUT", entity_type="users", entity_id=token_row.user_id, actor_user_id=token_row.user_id)
            db.commit()
    response.delete_cookie("nlg_refresh_token", path="/api/v1/auth")
    return {"message": "Logged out"}


@router.get("/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _user_profile(db, user)


@router.post("/change-password")
def change_password(payload: ChangePasswordRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash or ""):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if len(payload.new_password) < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters")
    user.password_hash = hash_password(payload.new_password)
    # Revoke all existing refresh sessions so stolen tokens cannot renew after password change
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None)).update({"revoked_at": utc_now()})
    log_event(db, action="PASSWORD_CHANGE", entity_type="users", entity_id=user.id, actor_user_id=user.id)
    db.commit()
    return {"message": "Password updated"}
