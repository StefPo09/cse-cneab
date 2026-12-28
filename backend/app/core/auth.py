import base64
import binascii
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.models.auth_session import AuthSession
from app.models.team_member import TeamMember
from app.models.user import User

SESSION_COOKIE = "cse_admin_session"
BROWSER_COOKIE = "cse_browser_id"
BROWSER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
# How precise "last activity" is; a finer one would write on every request.
LAST_SEEN_STEP = timedelta(minutes=5)


def issue_browser_id() -> str:
    return secrets.token_urlsafe(32)


def sign_browser_id(browser_id: str) -> str:
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(status_code=503, detail="Autentificarea nu este configurată complet pe server.")
    signature = hmac.new(secret.encode(), b"browser-id:" + browser_id.encode(), hashlib.sha256).digest()
    return f"{browser_id}.{_encode(signature)}"


def verify_browser_cookie(value: str | None) -> str | None:
    if not value or settings.auth_secret_key is None:
        return None
    try:
        browser_id, encoded_signature = value.split(".", maxsplit=1)
        if len(browser_id) < 32 or len(browser_id) > 128:
            return None
        expected = hmac.new(settings.auth_secret_key.encode(), b"browser-id:" + browser_id.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _decode(encoded_signature)):
            return None
        return browser_id
    except (ValueError, TypeError, binascii.Error):
        return None


def browser_identifier_hash(browser_id: str) -> str:
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(status_code=503, detail="Autentificarea nu este configurată complet pe server.")
    return hmac.new(secret.encode(), b"browser-ban:" + browser_id.encode(), hashlib.sha256).hexdigest()


@dataclass(frozen=True)
class CurrentUser:
    id: int
    username: str
    display_name: str
    role: Literal["admin", "president", "vice_president", "secretary", "user"]
    member_id: int | None = None
    must_change_password: bool = False
    session_id: str = ""


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_session_token(session_id: str) -> str:
    if settings.auth_secret_key is None:
        raise HTTPException(status_code=503, detail="Autentificarea nu este configurată.")
    payload = {
        "session_id": session_id,
        "expires_at": int(time.time()) + settings.session_ttl_seconds,
    }
    encoded_payload = _encode(json.dumps(payload, separators=(",", ":")).encode())
    signature = hmac.new(
        settings.auth_secret_key.encode(), encoded_payload.encode(), hashlib.sha256
    ).digest()
    return f"{encoded_payload}.{_encode(signature)}"


def _decode_session_token(token: str) -> dict[str, object] | None:
    if settings.auth_secret_key is None:
        return None
    try:
        encoded_payload, encoded_signature = token.split(".", maxsplit=1)
        expected_signature = hmac.new(
            settings.auth_secret_key.encode(),
            encoded_payload.encode(),
            hashlib.sha256,
        ).digest()
        if not hmac.compare_digest(expected_signature, _decode(encoded_signature)):
            return None
        payload = json.loads(_decode(encoded_payload))
        if not isinstance(payload, dict) or int(payload.get("expires_at", 0)) <= time.time():
            return None
        return payload
    except (ValueError, TypeError, json.JSONDecodeError, binascii.Error):
        return None


async def get_authenticated_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    """A valid session, including one that still has to change its password."""
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Autentificarea este necesară.")

    payload = _decode_session_token(token)
    if payload is None:
        raise HTTPException(status_code=401, detail="Sesiunea a expirat.")

    session_id = payload.get("session_id")
    session = await db.get(AuthSession, session_id) if isinstance(session_id, str) else None
    if session is None or session.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Sesiunea a fost revocată sau nu mai este validă.")
    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Sesiunea a expirat.")

    user = await db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Sesiune invalidă.")

    if user.member_id is not None:
        member = await db.get(TeamMember, user.member_id)
        if member is None or not member.is_active:
            raise HTTPException(status_code=401, detail="Contul BEx nu mai este activ.")
    now = datetime.now(timezone.utc)
    last_seen = session.last_seen_at
    if last_seen is not None and last_seen.tzinfo is None:
        last_seen = last_seen.replace(tzinfo=timezone.utc)
    if last_seen is None or now - last_seen >= LAST_SEEN_STEP:
        await db.execute(
            update(AuthSession)
            .where(AuthSession.session_id == session.session_id)
            .values(last_seen_at=now)
        )
        await db.commit()
    return CurrentUser(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        member_id=user.member_id,
        must_change_password=user.must_change_password,
        session_id=session.session_id,
    )


async def get_current_user(
    user: CurrentUser = Depends(get_authenticated_user),
) -> CurrentUser:
    if user.must_change_password:
        raise HTTPException(status_code=403, detail="Trebuie să îți schimbi parola înainte de a continua.")
    return user


async def get_optional_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CurrentUser | None:
    if not request.cookies.get(SESSION_COOKIE):
        return None
    user = await get_authenticated_user(request, db)
    # With a temporary password, public endpoints treat the visitor as anonymous.
    return None if user.must_change_password else user


def validate_request_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in {
        allowed.rstrip("/") for allowed in settings.cors_origins
    }:
        raise HTTPException(status_code=403, detail="Origine neautorizată.")


def require_roles(*roles: str):
    async def dependency(
        request: Request,
        user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        validate_request_origin(request)
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Nu ai permisiunea necesară.")
        return user

    return dependency
