import asyncio
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import case, delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.accounts import (
    MAX_LOGIN_FAILURES,
    active_admins,
    find_user,
    revoke_sessions,
)
from app.core.auth import (
    SESSION_COOKIE,
    CurrentUser,
    browser_identifier_hash,
    create_session_token,
    get_authenticated_user,
    validate_request_origin,
    _decode_session_token,
)
from app.core.config import settings
from app.core.email import send_staff_email
from app.core.db import get_db
from app.core.login_delay import (
    client_ip_key,
    is_known_browser,
    release_attempt,
    remember_browser,
    reserve_attempt,
)
from app.core.passwords import hash_password, needs_rehash, verify_password
from app.models.auth_session import AuthSession
from app.models.login_attempt import LoginAttempt
from app.models.notification import Notification
from app.models.team_member import TeamMember
from app.models.user import User
from app.schemas.auth import LoginRequest, PasswordChangeRequest, UserResponse

router = APIRouter()
LOGIN_FAILURE_WINDOW = timedelta(minutes=15)
LOGIN_ATTEMPT_RETENTION = timedelta(days=1)
BANNED_DETAIL = "Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul."


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _login_client_hash(request: Request) -> str:
    browser_id = getattr(request.state, "browser_id", None)
    if not isinstance(browser_id, str):
        raise HTTPException(status_code=503, detail="Identitatea browserului nu a putut fi inițializată.")
    return browser_identifier_hash(browser_id)


def describe_browser(user_agent: str) -> str:
    """A short, rough label so an admin can tell bans apart."""
    browser = next(
        (name for marker, name in (
            ("Edg", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"),
            ("Chrome/", "Chrome"), ("CriOS/", "Chrome"), ("Safari/", "Safari"),
        ) if marker in user_agent),
        "Browser necunoscut",
    )
    system = next(
        (name for marker, name in (
            ("Windows", "Windows"), ("Android", "Android"), ("iPhone", "iPhone"),
            ("iPad", "iPad"), ("Mac OS", "macOS"), ("Linux", "Linux"),
        ) if marker in user_agent),
        None,
    )
    return f"{browser} pe {system}" if system else browser


def _increment_failed_attempt(browser_hash: str, now: datetime):
    expired = LoginAttempt.window_started_at <= now - LOGIN_FAILURE_WINDOW
    return update(LoginAttempt).where(
        LoginAttempt.browser_id_hash == browser_hash,
        LoginAttempt.failed_attempts < MAX_LOGIN_FAILURES,
    ).values(
        window_started_at=case((expired, now), else_=LoginAttempt.window_started_at),
        failed_attempts=case((expired, 1), else_=LoginAttempt.failed_attempts + 1),
    ).execution_options(synchronize_session=False)


async def _record_failed_attempt(db: AsyncSession, browser_hash: str, now: datetime) -> int:
    await db.execute(delete(LoginAttempt).where(
        LoginAttempt.window_started_at <= now - LOGIN_ATTEMPT_RETENTION,
        LoginAttempt.failed_attempts < MAX_LOGIN_FAILURES,
    ))
    attempts_query = select(LoginAttempt.failed_attempts).where(
        LoginAttempt.browser_id_hash == browser_hash
    )
    result = await db.execute(_increment_failed_attempt(browser_hash, now))
    if result.rowcount:
        attempts = await db.scalar(attempts_query)
        await db.commit()
        return int(attempts or 0)
    db.add(LoginAttempt(
        browser_id_hash=browser_hash,
        failed_attempts=1,
        window_started_at=now,
    ))
    try:
        await db.commit()
        return 1
    except IntegrityError:
        await db.rollback()
        result = await db.execute(_increment_failed_attempt(browser_hash, now))
        attempts = await db.scalar(attempts_query)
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


async def _record_ban(
    db: AsyncSession,
    browser_hash: str,
    now: datetime,
    *,
    user_agent: str,
    attempted_user_id: int | None,
) -> None:
    await db.execute(update(LoginAttempt).where(LoginAttempt.browser_id_hash == browser_hash).values(
        banned_at=now,
        browser_label=describe_browser(user_agent),
        attempted_user_id=attempted_user_id,
    ).execution_options(synchronize_session=False))
    message = (
        f"Un profil de browser a fost blocat permanent după {MAX_LOGIN_FAILURES} "
        f"încercări nereușite în 15 minute. Identificator intern: {browser_hash}. "
    )
    admins = await active_admins(db)
    for admin in admins:
        db.add(Notification(
            user_id=admin.id,
            title="Browser blocat permanent",
            message=message + "Îl poți debloca din secțiunea „Browsere blocate”.",
            priority="important",
            href="/admin#browsere-blocate",
        ))
    recipients = [admin.email for admin in admins if admin.email]
    await db.commit()
    if recipients:
        await asyncio.to_thread(
            send_staff_email,
            recipients,
            subject="IMPORTANTĂ: profil de browser blocat — CȘE CNEAB",
            message=message + "Îl poți debloca din panoul de administrare.",
        )


def to_response(user: CurrentUser | User, display_name: str | None = None) -> UserResponse:
    return UserResponse(
        username=user.username,
        display_name=display_name or user.display_name,
        role=user.role,
        member_id=user.member_id,
        must_change_password=user.must_change_password,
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
    ip_key = client_ip_key(request)
    now = _utc_now()
    if await _active_failed_attempts(db, browser_hash, now) >= MAX_LOGIN_FAILURES:
        raise HTTPException(status_code=403, detail=BANNED_DETAIL)

    user = await find_user(db, payload.username)
    user_id = user.id if user else None
    password_hash = user.password_hash if user and user.is_active else None
    # A browser that already signed in to this account skips the IP delay, so
    # that others on the same network cannot hold its owner up.
    reserved = user_id is None or not await is_known_browser(db, browser_hash, user_id, now)
    if reserved:
        await reserve_attempt(db, ip_key, now)
    else:
        await db.commit()

    if not await verify_password(password_hash, payload.password):
        attempts = await _record_failed_attempt(db, browser_hash, now)
        if attempts >= MAX_LOGIN_FAILURES:
            await _record_ban(
                db,
                browser_hash,
                now,
                user_agent=request.headers.get("user-agent", ""),
                attempted_user_id=user_id,
            )
            raise HTTPException(status_code=403, detail=BANNED_DETAIL)
        if attempts == MAX_LOGIN_FAILURES - 1:
            raise HTTPException(
                status_code=401,
                detail="Date incorecte. ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca acest browser să fie blocat permanent.",
                headers={"X-Login-Warning": "one-attempt-remaining"},
            )
        raise HTTPException(status_code=401, detail="Numele de utilizator sau parola sunt incorecte.")

    user = await db.get(User, user_id, populate_existing=True)
    display_name = user.display_name
    if user.member_id is not None:
        member = await db.get(TeamMember, user.member_id)
        if member is None or not member.is_active:
            if reserved:
                await release_attempt(db, ip_key)
                await db.commit()
            raise HTTPException(status_code=503, detail="Contul BEx nu este asociat unui membru activ.")
        display_name = member.name
    if needs_rehash(user.password_hash):
        user.password_hash = await hash_password(payload.password)

    if reserved:
        await release_attempt(db, ip_key)
    await db.execute(delete(LoginAttempt).where(LoginAttempt.browser_id_hash == browser_hash))
    await db.execute(delete(AuthSession).where(
        (AuthSession.expires_at <= now)
        | (AuthSession.revoked_at.is_not(None) & (AuthSession.revoked_at <= now - timedelta(days=30)))
    ))
    await remember_browser(db, browser_hash, user.id, now)
    session_id = secrets.token_urlsafe(32)
    expires_at = now + timedelta(seconds=settings.session_ttl_seconds)
    db.add(AuthSession(session_id=session_id, user_id=user.id, expires_at=expires_at))
    result = to_response(user, display_name)
    await db.commit()
    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session_token(session_id),
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
    return result


@router.get("/me", response_model=UserResponse)
async def get_me(user: CurrentUser = Depends(get_authenticated_user)) -> UserResponse:
    return to_response(user)


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    payload: PasswordChangeRequest,
    request: Request,
    current: CurrentUser = Depends(get_authenticated_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    validate_request_origin(request)
    user = await db.get(User, current.id)
    if not await verify_password(user.password_hash, payload.current_password):
        raise HTTPException(status_code=400, detail="Parola actuală este incorectă.")
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=422, detail="Parola nouă trebuie să fie diferită.")
    user.password_hash = await hash_password(payload.new_password)
    user.must_change_password = False
    await revoke_sessions(db, user.id, keep=current.session_id)
    await db.commit()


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
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
