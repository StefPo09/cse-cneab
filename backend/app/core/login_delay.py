"""Temporary, growing delay for failed logins, per IP address and per account."""

import hashlib
import hmac
import ipaddress
import math
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request
from sqlalchemy import case, delete, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.accounts import username_key
from app.core.client_ip import normalized_client_ip
from app.core.config import settings
from app.models.known_browser import KnownBrowser
from app.models.login_ip_delay import LoginIpDelay

FREE_FAILURES = 5
# Failures spread over many addresses. Higher, so that a person mistyping from a
# new device is not held up.
FREE_ACCOUNT_FAILURES = 20
FIRST_DELAY = timedelta(seconds=30)
MAX_DELAY = timedelta(minutes=15)
FAILURE_MEMORY = timedelta(hours=24)
KNOWN_BROWSER_AGE = timedelta(days=90)


def delay_after(failures: int, free: int = FREE_FAILURES) -> timedelta | None:
    """30 s after failure number `free`, doubling with each one, up to 15 minutes."""
    if failures < free:
        return None
    return min(FIRST_DELAY * 2 ** min(failures - free, 10), MAX_DELAY)


def client_ip_key(request: Request, purpose: bytes = b"login-ip-delay:") -> str:
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(status_code=503, detail="Autentificarea nu este configurată complet pe server.")
    address = normalized_client_ip(request)
    if address is None:
        raise HTTPException(status_code=503, detail="Adresa IP a clientului nu a putut fi identificată.")
    packed = address.packed
    if isinstance(address, ipaddress.IPv6Address):
        packed = packed[:8]  # one client usually controls a whole /64
    return hmac.new(secret.encode(), purpose + packed, hashlib.sha256).hexdigest()


def account_key(username: str) -> str:
    """The same for a name that has no account, so a delay reveals nothing."""
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(status_code=503, detail="Autentificarea nu este configurată complet pe server.")
    name = username_key(username).encode()
    return hmac.new(secret.encode(), b"login-account-delay:" + name, hashlib.sha256).hexdigest()


async def is_known_browser(db: AsyncSession, browser_hash: str, user_id: int, now: datetime) -> bool:
    found = await db.scalar(
        select(KnownBrowser.user_id).where(
            KnownBrowser.browser_id_hash == browser_hash,
            KnownBrowser.user_id == user_id,
            KnownBrowser.last_login_at > now - KNOWN_BROWSER_AGE,
        )
    )
    return found is not None


async def remember_browser(db: AsyncSession, browser_hash: str, user_id: int, now: datetime) -> None:
    await db.execute(delete(KnownBrowser).where(KnownBrowser.last_login_at <= now - KNOWN_BROWSER_AGE))
    await db.merge(KnownBrowser(browser_id_hash=browser_hash, user_id=user_id, last_login_at=now))


async def reserve_attempt(
    db: AsyncSession,
    ip_key: str,
    now: datetime,
    message: str = "Prea multe încercări de autentificare.",
    free: int = FREE_FAILURES,
) -> None:
    """Count an attempt as failed before checking the password, or raise 429.

    Counting first means parallel requests cannot all slip in before the delay
    is set. A successful login gives the attempt back.
    """
    await db.execute(delete(LoginIpDelay).where(LoginIpDelay.last_failure_at <= now - FAILURE_MEMORY))
    delayed_until = case(
        *(
            (LoginIpDelay.failures + 1 >= failures, now + delay_after(failures, free))
            for failures in range(free + 5, free - 1, -1)
        ),
        else_=None,
    )
    not_delayed = or_(LoginIpDelay.delayed_until.is_(None), LoginIpDelay.delayed_until <= now)
    result = await db.execute(
        update(LoginIpDelay)
        .where(LoginIpDelay.ip_hash == ip_key, not_delayed)
        .values(
            failures=LoginIpDelay.failures + 1,
            last_failure_at=now,
            delayed_until=delayed_until,
        )
        .execution_options(synchronize_session=False)
    )
    if result.rowcount:
        await db.commit()
        return

    until = await db.scalar(select(LoginIpDelay.delayed_until).where(LoginIpDelay.ip_hash == ip_key))
    if until is None:
        db.add(LoginIpDelay(ip_hash=ip_key, failures=1, last_failure_at=now))
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            await reserve_attempt(db, ip_key, now, message, free)
        return

    await db.commit()
    if until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    seconds = max(1, math.ceil((until - now).total_seconds()))
    raise HTTPException(
        status_code=429,
        detail=f"{message} Încearcă din nou peste {seconds} secunde.",
        headers={"Retry-After": str(seconds)},
    )


async def release_attempt(db: AsyncSession, ip_key: str) -> None:
    await db.execute(
        update(LoginIpDelay)
        .where(LoginIpDelay.ip_hash == ip_key, LoginIpDelay.failures > 0)
        .values(failures=LoginIpDelay.failures - 1, delayed_until=None)
        .execution_options(synchronize_session=False)
    )
