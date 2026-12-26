import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import case, delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    SESSION_COOKIE,
    CurrentUser,
    authenticate,
    create_session_token,
    get_current_user,
    validate_request_origin,
)
from app.core.client_ip import normalized_client_ip
from app.core.config import settings
from app.core.db import get_db
from app.models.login_attempt import LoginAttempt
from app.models.team_member import TeamMember
from app.schemas.auth import LoginRequest, UserResponse

router = APIRouter()
MAX_LOGIN_FAILURES = 5
LOGIN_FAILURE_WINDOW = timedelta(minutes=15)
LOGIN_LOCKOUT = timedelta(minutes=15)
LOGIN_ATTEMPT_RETENTION = timedelta(days=1)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _login_client_hash(request: Request) -> str:
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Autentificarea nu este configurată complet pe server.",
        )
    address = normalized_client_ip(request)
    if address is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Adresa IP a clientului nu a putut fi identificată.",
        )
    return hmac.new(
        secret.encode(),
        b"login-attempt:" + address.packed,
        hashlib.sha256,
    ).hexdigest()


def _increment_failed_attempt(client_hash: str, now: datetime):
    expired = LoginAttempt.window_started_at <= now - LOGIN_FAILURE_WINDOW
    next_attempts = case(
        (expired, 1),
        else_=LoginAttempt.failed_attempts + 1,
    )
    return (
        update(LoginAttempt)
        .where(LoginAttempt.client_ip_hash == client_hash)
        .values(
            window_started_at=case(
                (expired, now),
                else_=LoginAttempt.window_started_at,
            ),
            failed_attempts=next_attempts,
            blocked_until=case(
                (next_attempts >= MAX_LOGIN_FAILURES, now + LOGIN_LOCKOUT),
                else_=None,
            ),
        )
    )


async def _record_failed_attempt(
    db: AsyncSession,
    client_hash: str,
    now: datetime,
) -> None:
    await db.execute(
        delete(LoginAttempt).where(
            LoginAttempt.window_started_at <= now - LOGIN_ATTEMPT_RETENTION
        )
    )
    update_result = await db.execute(_increment_failed_attempt(client_hash, now))
    if update_result.rowcount:
        await db.commit()
        return

    db.add(
        LoginAttempt(
            client_ip_hash=client_hash,
            failed_attempts=1,
            window_started_at=now,
            blocked_until=now + LOGIN_LOCKOUT
            if MAX_LOGIN_FAILURES <= 1
            else None,
        )
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        update_result = await db.execute(
            _increment_failed_attempt(client_hash, now)
        )
        if update_result.rowcount != 1:
            raise
        await db.commit()


def to_response(user: CurrentUser) -> UserResponse:
    return UserResponse(
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        member_id=user.member_id,
    )


@router.post("/login", response_model=UserResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    validate_request_origin(request)
    client_hash = _login_client_hash(request)
    now = _utc_now()
    blocked = await db.scalar(
        select(LoginAttempt.client_ip_hash).where(
            LoginAttempt.client_ip_hash == client_hash,
            LoginAttempt.blocked_until > now,
        )
    )
    if blocked is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Prea multe încercări de autentificare. Încearcă din nou mai târziu.",
            headers={"Retry-After": str(int(LOGIN_LOCKOUT.total_seconds()))},
        )

    account = authenticate(payload.username, payload.password)
    if account is None:
        await _record_failed_attempt(db, client_hash, now)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Numele de utilizator sau parola sunt incorecte.",
        )

    member_id = None
    if account.member_name is not None:
        result = await db.execute(
            select(TeamMember.id).where(
                TeamMember.name == account.member_name,
                TeamMember.is_active.is_(True),
            )
        )
        member_id = result.scalar_one_or_none()
        if member_id is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Contul BEx nu este asociat unui membru activ.",
            )

    await db.execute(
        delete(LoginAttempt).where(LoginAttempt.client_ip_hash == client_hash)
    )
    await db.commit()
    token = create_session_token(account, member_id)
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
    return UserResponse(
        username=account.username,
        display_name=account.display_name,
        role=account.role,
        member_id=member_id,
    )


@router.get("/me", response_model=UserResponse)
async def get_me(user: CurrentUser = Depends(get_current_user)) -> UserResponse:
    return to_response(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response) -> None:
    validate_request_origin(request)
    response.delete_cookie(
        key=SESSION_COOKIE,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
