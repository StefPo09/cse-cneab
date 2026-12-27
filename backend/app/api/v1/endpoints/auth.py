import asyncio
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import case, delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    SESSION_COOKIE,
    CurrentUser,
    authenticate,
    browser_identifier_hash,
    create_session_token,
    get_current_user,
    validate_request_origin,
    _decode_session_token,
)
from app.core.config import settings
from app.core.email import send_staff_email
from app.core.db import get_db
from app.models.auth_session import AuthSession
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
    browser_id = getattr(request.state, "browser_id", None)
    if not isinstance(browser_id, str):
        raise HTTPException(status_code=503, detail="Identitatea browserului nu a putut fi inițializată.")
    return browser_identifier_hash(browser_id)


def _increment_failed_attempt(browser_hash: str, now: datetime):
    expired = LoginAttempt.window_started_at <= now - LOGIN_FAILURE_WINDOW
    return update(LoginAttempt).where(
        LoginAttempt.browser_id_hash == browser_hash,
        LoginAttempt.failed_attempts < MAX_LOGIN_FAILURES,
    ).values(
        window_started_at=case((expired, now), else_=LoginAttempt.window_started_at),
        failed_attempts=case((expired, 1), else_=LoginAttempt.failed_attempts + 1),
        blocked_until=None,
    )


async def _record_failed_attempt(db: AsyncSession, browser_hash: str, now: datetime) -> int:
    await db.execute(delete(LoginAttempt).where(
        LoginAttempt.window_started_at <= now - LOGIN_ATTEMPT_RETENTION,
        LoginAttempt.failed_attempts < MAX_LOGIN_FAILURES,
    ))
    result = await db.execute(_increment_failed_attempt(browser_hash, now))
    if result.rowcount:
        attempts = await db.scalar(select(LoginAttempt.failed_attempts).where(
            LoginAttempt.browser_id_hash == browser_hash
        ))
        await db.commit()
        return int(attempts or 0)
    db.add(LoginAttempt(
        browser_id_hash=browser_hash,
        failed_attempts=1,
        window_started_at=now,
        blocked_until=None,
    ))
    try:
        await db.commit()
        return 1
    except IntegrityError:
        await db.rollback()
        result = await db.execute(_increment_failed_attempt(browser_hash, now))
        attempts = await db.scalar(select(LoginAttempt.failed_attempts).where(
            LoginAttempt.browser_id_hash == browser_hash
        ))
        await db.commit()
        if result.rowcount != 1 and attempts is None:
            raise
        return int(attempts or 0)


async def _active_failed_attempts(db: AsyncSession, browser_hash: str, now: datetime) -> int:
    attempt = await db.get(LoginAttempt, browser_hash)
    if attempt is None:
        return 0
    if attempt.failed_attempts >= MAX_LOGIN_FAILURES:
        return MAX_LOGIN_FAILURES
    started = attempt.window_started_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    if started <= now - LOGIN_FAILURE_WINDOW:
        await db.delete(attempt)
        await db.commit()
        return 0
    return attempt.failed_attempts


async def _notify_browser_ban(db: AsyncSession, browser_hash: str) -> None:
    db.add(Notification(
        username=settings.admin_username or "",
        title="Browser blocat permanent",
        message=(
            f"Un profil de browser a fost blocat permanent după {MAX_LOGIN_FAILURES} "
            f"încercări nereușite în 15 minute. Identificator intern: {browser_hash[:12]}. "
            "Pentru deblocare, șterge înregistrarea corespunzătoare din tabela login_attempts."
        ),
        priority="important",
        href="/admin#notificari",
    ))
    await db.commit()
    if settings.admin_email:
        await asyncio.to_thread(
            send_staff_email,
            [str(settings.admin_email)],
            subject="IMPORTANTĂ: profil de browser blocat — CȘE CNEAB",
            message=(
                f"Un profil de browser a fost blocat permanent după {MAX_LOGIN_FAILURES} "
                f"încercări nereușite în 15 minute. Identificator intern: {browser_hash[:12]}. "
                "Pentru deblocare, elimină înregistrarea din tabela login_attempts."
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
    browser_hash = _login_client_hash(request)
    now = _utc_now()
    attempts = await _active_failed_attempts(db, browser_hash, now)
    if attempts >= MAX_LOGIN_FAILURES:
        raise HTTPException(status_code=403, detail="Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul.")

    account = authenticate(payload.username, payload.password)
    if account is None:
        attempts = await _record_failed_attempt(db, browser_hash, now)
        if attempts >= MAX_LOGIN_FAILURES:
            await _notify_browser_ban(db, browser_hash)
            raise HTTPException(status_code=403, detail="Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul.")
        if attempts == MAX_LOGIN_FAILURES - 1:
            raise HTTPException(
                status_code=401,
                detail="Date incorecte. ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca acest browser să fie blocat permanent.",
                headers={"X-Login-Warning": "one-attempt-remaining"},
            )
        raise HTTPException(status_code=401, detail="Numele de utilizator sau parola sunt incorecte.")

    member_id = None
    if account.member_name is not None:
        result = await db.execute(select(TeamMember.id).where(
            TeamMember.name == account.member_name,
            TeamMember.is_active.is_(True),
        ))
        member_id = result.scalar_one_or_none()
        if member_id is None:
            raise HTTPException(status_code=503, detail="Contul BEx nu este asociat unui membru activ.")

    await db.execute(delete(LoginAttempt).where(LoginAttempt.browser_id_hash == browser_hash))
    await db.execute(delete(AuthSession).where(
        (AuthSession.expires_at <= now)
        | (AuthSession.revoked_at.is_not(None) & (AuthSession.revoked_at <= now - timedelta(days=30)))
    ))
    session_id = secrets.token_urlsafe(32)
    expires_at = now + timedelta(seconds=settings.session_ttl_seconds)
    db.add(AuthSession(session_id=session_id, username=account.username, expires_at=expires_at))
    await db.commit()
    token = create_session_token(account, member_id, session_id)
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
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> None:
    validate_request_origin(request)
    token = request.cookies.get(SESSION_COOKIE)
    payload = _decode_session_token(token) if token else None
    session_id = payload.get("session_id") if payload else None
    if isinstance(session_id, str):
        session = await db.get(AuthSession, session_id)
        if session is not None and session.revoked_at is None:
            session.revoked_at = _utc_now()
            await db.commit()
    response.delete_cookie(
        key=SESSION_COOKIE,
        httponly=True,
        secure=settings.environment != "development",
        samesite="lax",
        path="/",
    )
