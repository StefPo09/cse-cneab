import base64
import binascii
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Literal

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.models.auth_session import AuthSession
from app.models.team_member import TeamMember

SESSION_COOKIE = "cse_admin_session"
BROWSER_COOKIE = "cse_browser_id"
BROWSER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365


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
class Account:
    username: str
    password: str
    display_name: str
    role: Literal["admin", "president", "vice_president", "secretary"]
    member_name: str | None = None
    email: str | None = None


@dataclass(frozen=True)
class CurrentUser:
    username: str
    display_name: str
    role: Literal["admin", "president", "vice_president", "secretary"]
    member_id: int | None = None


def configured_accounts() -> list[Account]:
    values = [
        (settings.admin_username, settings.admin_password),
        (settings.bex_1_username, settings.bex_1_password),
        (settings.bex_2_username, settings.bex_2_password),
        (settings.bex_3_username, settings.bex_3_password),
        (settings.bex_4_username, settings.bex_4_password),
        (settings.bex_5_username, settings.bex_5_password),
    ]
    if (
        not settings.auth_secret_key
        or len(settings.auth_secret_key) < 32
        or any(not username or not password for username, password in values)
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Autentificarea nu este configurată complet pe server.",
        )

    usernames = [username for username, _ in values if username is not None]
    if len({username.casefold() for username in usernames}) != 6:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Numele conturilor trebuie să fie unice.",
        )
    if any(len(password or "") < 12 for _, password in values):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Parolele conturilor trebuie să aibă cel puțin 12 caractere.",
        )
    passwords = [password for _, password in values if password is not None]
    if len(set(passwords)) != 6:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Fiecare cont trebuie să aibă o parolă diferită.",
        )

    return [
        Account(
            username=settings.admin_username or "",
            password=settings.admin_password or "",
            display_name="Administrator",
            role="admin",
            email=str(settings.admin_email) if settings.admin_email else None,
        ),
        Account(
            username=settings.bex_1_username or "",
            password=settings.bex_1_password or "",
            display_name=settings.bex_1_name,
            role="president",
            member_name=settings.bex_1_name,
            email=str(settings.bex_1_email) if settings.bex_1_email else None,
        ),
        Account(
            username=settings.bex_2_username or "",
            password=settings.bex_2_password or "",
            display_name=settings.bex_2_name,
            role="vice_president",
            member_name=settings.bex_2_name,
            email=str(settings.bex_2_email) if settings.bex_2_email else None,
        ),
        Account(
            username=settings.bex_3_username or "",
            password=settings.bex_3_password or "",
            display_name=settings.bex_3_name,
            role="vice_president",
            member_name=settings.bex_3_name,
            email=str(settings.bex_3_email) if settings.bex_3_email else None,
        ),
        Account(
            username=settings.bex_4_username or "",
            password=settings.bex_4_password or "",
            display_name=settings.bex_4_name,
            role="vice_president",
            member_name=settings.bex_4_name,
            email=str(settings.bex_4_email) if settings.bex_4_email else None,
        ),
        Account(
            username=settings.bex_5_username or "",
            password=settings.bex_5_password or "",
            display_name=settings.bex_5_name,
            role="secretary",
            member_name=settings.bex_5_name,
            email=str(settings.bex_5_email) if settings.bex_5_email else None,
        ),
    ]


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_session_token(account: Account, member_id: int | None, session_id: str) -> str:
    if settings.auth_secret_key is None:
        raise HTTPException(status_code=503, detail="Autentificarea nu este configurată.")
    payload = {
        "username": account.username,
        "session_id": session_id,
        "role": account.role,
        "member_id": member_id,
        "credential_tag": hmac.new(
            settings.auth_secret_key.encode(),
            account.password.encode(),
            hashlib.sha256,
        ).hexdigest(),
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


def authenticate(username: str, password: str) -> Account | None:
    accounts = configured_accounts()
    matched: Account | None = None
    for account in accounts:
        username_matches = hmac.compare_digest(
            account.username.casefold().encode(), username.casefold().encode()
        )
        password_matches = hmac.compare_digest(
            account.password.encode(), password.encode()
        )
        if username_matches and password_matches:
            matched = account
    return matched


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Autentificarea este necesară.")

    payload = _decode_session_token(token)
    if payload is None:
        raise HTTPException(status_code=401, detail="Sesiunea a expirat.")

    accounts = configured_accounts()
    account = next(
        (item for item in accounts if item.username == payload.get("username")),
        None,
    )
    if account is None or payload.get("role") != account.role:
        raise HTTPException(status_code=401, detail="Sesiune invalidă.")
    expected_tag = hmac.new(
        (settings.auth_secret_key or "").encode(),
        account.password.encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(str(payload.get("credential_tag", "")), expected_tag):
        raise HTTPException(status_code=401, detail="Sesiune invalidă.")

    session_id = payload.get("session_id")
    session = await db.get(AuthSession, session_id) if isinstance(session_id, str) else None
    if session is None or session.username != account.username or session.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Sesiunea a fost revocată sau nu mai este validă.")

    member_id = payload.get("member_id")
    display_name = account.display_name
    if account.member_name is not None:
        member = await db.get(TeamMember, member_id) if isinstance(member_id, int) else None
        if (
            member is None
            or not member.is_active
            or member.name != account.member_name
        ):
            raise HTTPException(status_code=401, detail="Contul BEx nu mai este activ.")
        display_name = member.name
    return CurrentUser(
        username=account.username,
        display_name=display_name,
        role=account.role,
        member_id=member_id if isinstance(member_id, int) else None,
    )


async def get_optional_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CurrentUser | None:
    if not request.cookies.get(SESSION_COOKIE):
        return None
    return await get_current_user(request, db)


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
