"""Account rules shared by the API and the command line."""

from datetime import datetime, timezone
import re
import unicodedata

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth_session import AuthSession
from app.models.known_browser import KnownBrowser
from app.models.login_attempt import LoginAttempt
from app.models.passkey import WebAuthnChallenge
from app.models.password_reset_token import PasswordResetToken
from app.models.password_change_attempt import PasswordChangeAttempt
from app.models.role import Role
from app.models.two_factor import TwoFactorChallenge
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


class RoleLimitError(Exception):
    pass


async def check_role_limit(db: AsyncSession, role_code: str) -> None:
    """Refuse more active holders than the role allows.

    Call after flushing the change: the write takes SQLite's lock, so two
    simultaneous changes cannot both pass.
    """
    role = await db.get(Role, role_code)
    if role is None or role.max_active is None:
        return
    holders = await db.scalar(
        select(func.count()).select_from(User).where(User.role == role_code, User.is_active.is_(True))
    )
    if holders > role.max_active:
        raise RoleLimitError(
            f"Rolul „{role.name}” este deja ocupat (maximum {role.max_active} "
            "conturi active). Schimbă mai întâi rolul unuia dintre ele."
        )


def _ascii_words(value: str) -> list[str]:
    plain = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.findall(r"[a-z0-9]+", plain.lower())


async def suggest_username(db: AsyncSession, first_name: str, last_name: str) -> str:
    """firstname.lastname from the first given name, numbered if already taken."""
    parts = ["".join(_ascii_words(first_name)[:1]), "".join(_ascii_words(last_name))]
    base = ".".join(part for part in parts if part)[:140] or "utilizator"
    username, number = base, 1
    while await find_user(db, username) is not None:
        number += 1
        username = f"{base}{number}"
    return username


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


async def cancel_reset_links(db: AsyncSession, user_id: int) -> None:
    """Runs on every password, address or access change; unfinished two-factor steps end too."""
    await db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user_id))
    await db.execute(delete(TwoFactorChallenge).where(TwoFactorChallenge.user_id == user_id))


async def end_user_access(db: AsyncSession, user_id: int) -> None:
    """Sign the user out everywhere and forget their known browsers."""
    await revoke_sessions(db, user_id)
    await cancel_reset_links(db, user_id)
    await db.execute(delete(WebAuthnChallenge).where(WebAuthnChallenge.user_id == user_id))
    await db.execute(delete(KnownBrowser).where(KnownBrowser.user_id == user_id))
    await db.execute(delete(PasswordChangeAttempt).where(PasswordChangeAttempt.user_id == user_id))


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
