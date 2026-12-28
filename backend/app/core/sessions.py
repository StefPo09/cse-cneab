"""Creating sessions, and proving the password again. Shared by every sign-in method."""

from datetime import datetime, timedelta, timezone
import secrets

from fastapi import HTTPException, Request, Response
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import SESSION_COOKIE, create_session_token
from app.core.config import settings
from app.core.passwords import verify_password
from app.core.security_events import describe_browser
from app.models.auth_session import AuthSession
from app.models.password_change_attempt import PasswordChangeAttempt
from app.models.user import User

PASSWORD_WINDOW = timedelta(minutes=15)
PASSWORD_LOCK = timedelta(minutes=15)
MAX_PASSWORD_FAILURES = 5


def aware(value: datetime) -> datetime:
    """SQLite gives timestamps back without their zone; they are stored as UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


async def start_session(
    db: AsyncSession, request: Request, user: User, now: datetime, method: str
) -> str:
    """Add a session to the caller's transaction and return its identifier."""
    await db.execute(delete(AuthSession).where(
        (AuthSession.expires_at <= now)
        | (AuthSession.revoked_at.is_not(None) & (AuthSession.revoked_at <= now - timedelta(days=30)))
    ))
    session_id = secrets.token_urlsafe(32)
    db.add(AuthSession(
        session_id=session_id,
        user_id=user.id,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
        browser_label=describe_browser(request.headers.get("user-agent", "")),
        auth_method=method,
    ))
    return session_id


def set_session_cookie(response: Response, session_id: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session_token(session_id),
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )


async def check_current_password(db: AsyncSession, user: User, password: str, now: datetime) -> None:
    """Five wrong passwords lock the check for 15 minutes. Commits on failure."""
    attempt = await db.get(PasswordChangeAttempt, user.id)
    if attempt is not None:
        locked_until = attempt.locked_until and aware(attempt.locked_until)
        if locked_until is not None and locked_until > now:
            retry_after = max(1, int((locked_until - now).total_seconds()))
            raise HTTPException(
                status_code=429,
                detail="Prea multe încercări cu parola actuală incorectă. Încearcă din nou după expirarea pauzei.",
                headers={"Retry-After": str(retry_after)},
            )
        if aware(attempt.window_started_at) <= now - PASSWORD_WINDOW:
            attempt.failed_attempts = 0
            attempt.window_started_at = now
            attempt.locked_until = None
    if await verify_password(user.password_hash, password):
        if attempt is not None:
            await db.delete(attempt)
        return
    if attempt is None:
        attempt = PasswordChangeAttempt(user_id=user.id, failed_attempts=0, window_started_at=now)
        db.add(attempt)
    attempt.failed_attempts += 1
    if attempt.failed_attempts >= MAX_PASSWORD_FAILURES:
        attempt.locked_until = now + PASSWORD_LOCK
        await db.commit()
        raise HTTPException(
            status_code=429,
            detail="Prea multe încercări cu parola actuală incorectă. Încearcă din nou peste 15 minute.",
            headers={"Retry-After": str(int(PASSWORD_LOCK.total_seconds()))},
        )
    await db.commit()
    raise HTTPException(status_code=400, detail="Parola actuală este incorectă.")
