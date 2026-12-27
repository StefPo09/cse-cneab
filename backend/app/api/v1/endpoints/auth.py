import asyncio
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
from app.core.email import send_staff_email
from app.core.ip_bans import permanently_ban_ip
from app.core.config import settings
from app.core.db import get_db
from app.models.login_attempt import LoginAttempt
from app.models.notification import Notification
from app.models.team_member import TeamMember
from app.schemas.auth import LoginRequest, UserResponse

router = APIRouter()
MAX_LOGIN_FAILURES = 5
LOGIN_FAILURE_WINDOW = timedelta(minutes=15)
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
    return (
        update(LoginAttempt)
        .where(LoginAttempt.client_ip_hash == client_hash)
        .values(
            window_started_at=case(
                (expired, now),
                else_=LoginAttempt.window_started_at,
            ),
            failed_attempts=case(
                (expired, 1),
                else_=LoginAttempt.failed_attempts + 1,
            ),
            blocked_until=None,
        )
    )


async def _record_failed_attempt(
    db: AsyncSession,
    client_hash: str,
    now: datetime,
) -> int:
    await db.execute(
        delete(LoginAttempt).where(
            LoginAttempt.window_started_at <= now - LOGIN_ATTEMPT_RETENTION
        )
    )
    update_result = await db.execute(_increment_failed_attempt(client_hash, now))
    if update_result.rowcount:
        attempts = await db.scalar(
            select(LoginAttempt.failed_attempts).where(
                LoginAttempt.client_ip_hash == client_hash
            )
        )
        await db.commit()
        return int(attempts or 0)

    db.add(
        LoginAttempt(
            client_ip_hash=client_hash,
            failed_attempts=1,
            window_started_at=now,
            blocked_until=None,
        )
    )
    try:
        await db.commit()
        return 1
    except IntegrityError:
        await db.rollback()
        update_result = await db.execute(_increment_failed_attempt(client_hash, now))
        if update_result.rowcount != 1:
            raise
        attempts = await db.scalar(
            select(LoginAttempt.failed_attempts).where(
                LoginAttempt.client_ip_hash == client_hash
            )
        )
        await db.commit()
        return int(attempts or 0)


async def _active_failed_attempts(
    db: AsyncSession,
    client_hash: str,
    now: datetime,
) -> int:
    attempt = await db.get(LoginAttempt, client_hash)
    if attempt is None:
        return 0
    window_started_at = attempt.window_started_at
    if window_started_at.tzinfo is None:
        window_started_at = window_started_at.replace(tzinfo=timezone.utc)
    if window_started_at <= now - LOGIN_FAILURE_WINDOW:
        await db.delete(attempt)
        await db.commit()
        return 0
    return attempt.failed_attempts


async def _permanently_ban_login_ip(
    db: AsyncSession,
    client_address,
    client_hash: str,
) -> None:
    try:
        newly_banned = permanently_ban_ip(client_address)
    except (OSError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Nu am putut salva blocarea permanentă a adresei IP. Contactează administratorul.",
        ) from None

    await db.execute(
        delete(LoginAttempt).where(LoginAttempt.client_ip_hash == client_hash)
    )
    if newly_banned:
        address_text = client_address.compressed
        db.add(
            Notification(
                username=settings.admin_username or "",
                title="Blocare permanentă a unei adrese IP",
                message=(
                    f"Adresa IP {address_text} a fost blocată permanent după "
                    f"{MAX_LOGIN_FAILURES} încercări nereușite în intervalul de 15 minute. "
                    "Pentru deblocare, elimină adresa din fișierul ip_bans.json."
                ),
                priority="important",
                href="/admin#notificari",
            )
        )
    await db.commit()
    if newly_banned and settings.admin_email:
        await asyncio.to_thread(
            send_staff_email,
            [str(settings.admin_email)],
            subject="IMPORTANTĂ: adresă IP blocată permanent — CȘE CNEAB",
            message=(
                f"Adresa IP {address_text} a fost blocată permanent după "
                f"{MAX_LOGIN_FAILURES} încercări nereușite în intervalul de 15 minute. "
                "Elimină adresa din fișierul ip_bans.json pentru a o debloca."
            ),
        )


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
    client_address = normalized_client_ip(request)
    client_hash = _login_client_hash(request)
    now = _utc_now()

    failed_attempts = await _active_failed_attempts(db, client_hash, now)
    if failed_attempts >= MAX_LOGIN_FAILURES:
        if client_address is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Adresa IP a clientului nu a putut fi identificată.",
            )
        await _permanently_ban_login_ip(db, client_address, client_hash)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Adresa IP a fost blocată permanent. Contactează administratorul.",
        )

    account = authenticate(payload.username, payload.password)
    if account is None:
        attempts = await _record_failed_attempt(db, client_hash, now)
        if attempts == MAX_LOGIN_FAILURES - 1:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=(
                    "Numele de utilizator sau parola sunt incorecte. ATENȚIE: aceasta "
                    "a fost a patra încercare nereușită în 15 minute. Mai ai o singură "
                    "încercare înainte ca adresa IP să fie blocată permanent."
                ),
                headers={"X-Login-Warning": "one-attempt-remaining"},
            )
        if attempts >= MAX_LOGIN_FAILURES:
            if client_address is None:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Adresa IP a clientului nu a putut fi identificată.",
                )
            await _permanently_ban_login_ip(db, client_address, client_hash)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Adresa IP a fost blocată permanent. Contactează administratorul.",
            )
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
