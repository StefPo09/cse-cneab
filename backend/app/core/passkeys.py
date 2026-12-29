"""WebAuthn ceremonies. All cryptography is done by the `webauthn` library."""

from datetime import datetime, timedelta, timezone
import secrets

from fastapi import HTTPException, Request
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import (
    base64url_to_bytes,
    options_to_json_dict,
    parse_client_data_json,
)
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from app.core.accounts import end_user_access
from app.core.auth import browser_identifier_hash
from app.core.config import settings
from app.core.login_delay import client_ip_key
from app.core.security import notify_owner, record_event
from app.models.passkey import Passkey, WebAuthnChallenge, WebAuthnUserHandle
from app.models.user import User

MAX_PASSKEYS = 10
MAX_PENDING_PER_ADDRESS = 30
TRANSPORTS = ("internal", "hybrid", "usb", "nfc", "ble", "smart-card")


class PasskeyRejected(Exception):
    """A response that must not be trusted. The reason is never shown."""


def request_browser_hash(request: Request) -> str:
    browser_id = getattr(request.state, "browser_id", None)
    if not isinstance(browser_id, str):
        raise HTTPException(status_code=503, detail="Identitatea browserului nu a putut fi inițializată.")
    return browser_identifier_hash(browser_id)


def _relying_party(request: Request) -> tuple[str, list[str]]:
    return settings.webauthn_relying_party(request.headers.get("origin"))


async def _new_challenge(
    db: AsyncSession,
    request: Request,
    purpose: str,
    *,
    user_id: int | None = None,
    session_id: str | None = None,
) -> tuple[str, bytes]:
    now = datetime.now(timezone.utc)
    ip_hash = client_ip_key(request, b"passkey-challenge-ip:")
    await db.execute(delete(WebAuthnChallenge).where(WebAuthnChallenge.expires_at <= now))
    pending = await db.scalar(
        select(func.count()).select_from(WebAuthnChallenge).where(WebAuthnChallenge.ip_hash == ip_hash)
    )
    if pending >= MAX_PENDING_PER_ADDRESS:
        await db.commit()
        raise HTTPException(
            status_code=429,
            detail="Prea multe cereri de passkey. Încearcă din nou peste câteva minute.",
            headers={"Retry-After": str(settings.webauthn_challenge_ttl_seconds)},
        )
    ceremony_id, challenge = secrets.token_urlsafe(32), secrets.token_bytes(32)
    db.add(WebAuthnChallenge(
        id=ceremony_id,
        purpose=purpose,
        challenge=challenge,
        user_id=user_id,
        session_id=session_id,
        browser_hash=request_browser_hash(request),
        ip_hash=ip_hash,
        expires_at=now + timedelta(seconds=settings.webauthn_challenge_ttl_seconds),
    ))
    await db.commit()
    return ceremony_id, challenge


async def consume_challenge(
    db: AsyncSession,
    request: Request,
    ceremony_id: str,
    purpose: str,
    *,
    user_id: int | None = None,
    session_id: str | None = None,
) -> bytes:
    """Delete and commit before verifying, so no response is ever tried twice."""
    challenge = await db.scalar(
        delete(WebAuthnChallenge)
        .where(
            WebAuthnChallenge.id == ceremony_id,
            WebAuthnChallenge.purpose == purpose,
            WebAuthnChallenge.browser_hash == request_browser_hash(request),
            # "== None" becomes IS NULL.
            WebAuthnChallenge.user_id == user_id,
            WebAuthnChallenge.session_id == session_id,
            WebAuthnChallenge.expires_at > datetime.now(timezone.utc),
        )
        .returning(WebAuthnChallenge.challenge)
    )
    await db.commit()
    if challenge is None:
        raise PasskeyRejected("unknown, used or expired challenge")
    return challenge


async def user_passkeys(db: AsyncSession, user_id: int) -> list[Passkey]:
    return list(await db.scalars(
        select(Passkey).where(Passkey.user_id == user_id).order_by(Passkey.id)
    ))


def _descriptors(passkeys: list[Passkey]) -> list[PublicKeyCredentialDescriptor]:
    return [PublicKeyCredentialDescriptor(id=passkey.credential_id) for passkey in passkeys]


async def authentication_options(
    db: AsyncSession,
    request: Request,
    purpose: str,
    *,
    user_id: int | None = None,
    session_id: str | None = None,
) -> tuple[str, dict]:
    """Without a user, the authenticator offers its own accounts (no username)."""
    allowed = None
    if user_id is not None:
        allowed = _descriptors(await user_passkeys(db, user_id))
        if not allowed:
            raise HTTPException(status_code=409, detail="Contul tău nu are încă un passkey.")
    ceremony_id, challenge = await _new_challenge(
        db, request, purpose, user_id=user_id, session_id=session_id
    )
    options = generate_authentication_options(
        rp_id=_relying_party(request)[0],
        challenge=challenge,
        timeout=settings.webauthn_challenge_ttl_seconds * 1000,
        allow_credentials=allowed,
        user_verification=UserVerificationRequirement.REQUIRED,
    )
    return ceremony_id, options_to_json_dict(options)


def _check_same_origin(credential: dict) -> None:
    """The library does not look at this flag."""
    data = parse_client_data_json(base64url_to_bytes(credential["response"]["clientDataJSON"]))
    if data.cross_origin:
        raise PasskeyRejected("cross-origin ceremony")


async def find_passkey(db: AsyncSession, credential: dict) -> Passkey | None:
    try:
        credential_id = base64url_to_bytes(credential["rawId"])
    except (KeyError, TypeError, ValueError):
        return None
    return await db.scalar(select(Passkey).where(Passkey.credential_id == credential_id))


async def verify_assertion(
    db: AsyncSession, request: Request, passkey: Passkey, credential: dict, challenge: bytes
) -> None:
    """Check the signature and record the use in the caller's transaction."""
    rp_id, origins = _relying_party(request)
    try:
        verified = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origins,
            credential_public_key=passkey.public_key,
            credential_current_sign_count=passkey.sign_count,
            require_user_verification=True,
        )
        _check_same_origin(credential)
        handle = await db.get(WebAuthnUserHandle, passkey.user_id)
        claimed = credential["response"].get("userHandle")
        if claimed and (handle is None or base64url_to_bytes(claimed) != handle.handle):
            raise PasskeyRejected("credential does not belong to this account")
    except PasskeyRejected:
        raise
    except Exception as error:
        # The library raises several types for malformed input.
        raise PasskeyRejected(type(error).__name__) from error
    # Conditional on the old counter, so two uses cannot both move it.
    result = await db.execute(
        update(Passkey)
        .where(Passkey.id == passkey.id, Passkey.sign_count == passkey.sign_count)
        .values(
            sign_count=verified.new_sign_count,
            backed_up=verified.credential_backed_up,
            last_used_at=datetime.now(timezone.utc),
        )
    )
    if result.rowcount != 1:
        raise PasskeyRejected("concurrent use")


async def _user_handle(db: AsyncSession, user_id: int) -> bytes:
    stored = await db.get(WebAuthnUserHandle, user_id)
    if stored is None:
        stored = WebAuthnUserHandle(user_id=user_id, handle=secrets.token_bytes(32))
        db.add(stored)
    return stored.handle


async def registration_options(
    db: AsyncSession, request: Request, user: User, session_id: str
) -> tuple[str, dict]:
    existing = await user_passkeys(db, user.id)
    if len(existing) >= MAX_PASSKEYS:
        raise HTTPException(status_code=409, detail=f"Poți avea cel mult {MAX_PASSKEYS} passkey-uri.")
    handle = await _user_handle(db, user.id)
    ceremony_id, challenge = await _new_challenge(
        db, request, "register", user_id=user.id, session_id=session_id
    )
    options = generate_registration_options(
        rp_id=_relying_party(request)[0],
        rp_name=settings.webauthn_rp_name,
        user_id=handle,
        user_name=user.username,
        user_display_name=user.display_name,
        challenge=challenge,
        timeout=settings.webauthn_challenge_ttl_seconds * 1000,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=_descriptors(existing),
    )
    return ceremony_id, options_to_json_dict(options)


def verify_registration(
    request: Request, user_id: int, label: str, credential: dict, challenge: bytes
) -> Passkey:
    rp_id, origins = _relying_party(request)
    try:
        verified = verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origins,
            require_user_verification=True,
        )
        _check_same_origin(credential)
        reported = credential["response"].get("transports") or []
        transports = ",".join(name for name in TRANSPORTS if name in reported)
    except PasskeyRejected:
        raise
    except Exception as error:
        raise PasskeyRejected(type(error).__name__) from error
    now = datetime.now(timezone.utc)
    return Passkey(
        user_id=user_id,
        credential_id=verified.credential_id,
        public_key=verified.credential_public_key,
        sign_count=verified.sign_count,
        transports=transports,
        backup_eligible=verified.credential_device_type.value == "multi_device",
        backed_up=verified.credential_backed_up,
        label=label,
        created_at=now,
        updated_at=now,
    )


async def remove_all_passkeys(
    db: AsyncSession, user: User, *, actor_id: int | None = None, request: Request | None = None
) -> int:
    """Recovery by an administrator: removes the passkeys and ends every session.

    Adds to the caller's transaction and returns how many were removed.
    """
    result = await db.execute(delete(Passkey).where(Passkey.user_id == user.id))
    if not result.rowcount:
        return 0
    await end_user_access(db, user.id)
    await record_event(db, user.id, "passkeys_reset", request=request, actor_id=actor_id)
    notify_owner(
        db,
        user,
        "Passkey-urile contului au fost eliminate",
        "Administratorul a eliminat toate passkey-urile contului tău și ți-a închis sesiunile. "
        "Te poți autentifica în continuare cu parola.",
    )
    return result.rowcount
