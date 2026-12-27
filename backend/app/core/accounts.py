"""Account rules shared by the API and the command line."""

from datetime import datetime, timezone

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth_session import AuthSession
from app.models.known_browser import KnownBrowser
from app.models.login_attempt import LoginAttempt
from app.models.user import User

MAX_LOGIN_FAILURES = 5


def username_key(username: str) -> str:
    return username.strip().casefold()


async def find_user(db: AsyncSession, username: str) -> User | None:
    return await db.scalar(select(User).where(User.username_key == username_key(username)))


async def active_admins(db: AsyncSession) -> list[User]:
    result = await db.scalars(
        select(User).where(User.role == "admin", User.is_active.is_(True)).order_by(User.id)
    )
    return list(result)


async def count_active_admins(db: AsyncSession) -> int:
    return await db.scalar(
        select(func.count()).select_from(User).where(User.role == "admin", User.is_active.is_(True))
    )


async def revoke_sessions(db: AsyncSession, user_id: int, *, keep: str | None = None) -> None:
    statement = update(AuthSession).where(
        AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None)
    )
    if keep is not None:
        statement = statement.where(AuthSession.session_id != keep)
    await db.execute(statement.values(revoked_at=datetime.now(timezone.utc)))


async def end_user_access(db: AsyncSession, user_id: int) -> None:
    """Sign the user out everywhere and forget their known browsers."""
    await revoke_sessions(db, user_id)
    await db.execute(delete(KnownBrowser).where(KnownBrowser.user_id == user_id))


async def list_bans(db: AsyncSession) -> list[tuple[LoginAttempt, str | None]]:
    result = await db.execute(
        select(LoginAttempt, User.username)
        .outerjoin(User, User.id == LoginAttempt.attempted_user_id)
        .where(LoginAttempt.failed_attempts >= MAX_LOGIN_FAILURES)
        .order_by(LoginAttempt.banned_at.desc())
    )
    return [(attempt, username) for attempt, username in result]


async def remove_ban(db: AsyncSession, browser_hash: str) -> bool:
    result = await db.execute(
        delete(LoginAttempt).where(
            LoginAttempt.browser_id_hash == browser_hash,
            LoginAttempt.failed_attempts >= MAX_LOGIN_FAILURES,
        )
    )
    return bool(result.rowcount)
