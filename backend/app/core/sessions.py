"""The one way a session is started, whatever proved who the user is."""

from datetime import datetime, timedelta
import secrets

from fastapi import Request, Response
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import SESSION_COOKIE, create_session_token
from app.core.config import settings
from app.core.login_delay import remember_browser
from app.core.security import record_event, request_browser
from app.models.auth_session import AuthSession
from app.models.user import User


async def start_session(
    db: AsyncSession,
    response: Response,
    request: Request,
    user: User,
    *,
    method: str,
    browser_hash: str,
    now: datetime,
) -> None:
    """Commits, then sets the cookie."""
    await db.execute(delete(AuthSession).where(
        (AuthSession.expires_at <= now)
        | (AuthSession.revoked_at.is_not(None) & (AuthSession.revoked_at <= now - timedelta(days=30)))
    ))
    await remember_browser(db, browser_hash, user.id, now)
    session_id = secrets.token_urlsafe(32)
    db.add(AuthSession(
        session_id=session_id,
        user_id=user.id,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
        auth_method=method,
        browser_label=request_browser(request),
        last_seen_at=now,
    ))
    await record_event(db, user.id, "login", request=request, method=method)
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
