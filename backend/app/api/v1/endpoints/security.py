"""A staff member's own passkeys, sessions and security history."""

from datetime import datetime, timezone
import hashlib
import hmac

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import passkeys, two_factor
from app.core.accounts import revoke_sessions
from app.core.auth import CurrentUser, require_roles
from app.core.config import settings
from app.core.db import get_db
from app.core.security import (
    REAUTH_LIFETIME,
    check_current_password,
    notify_owner,
    record_event,
    utc,
)
from app.models.auth_session import AuthSession
from app.models.passkey import Passkey
from app.models.security_event import SecurityEvent
from app.models.user import STAFF_ROLES, User
from app.schemas.security import (
    CeremonyOptions,
    CeremonyResponse,
    PasskeyCreate,
    PasskeyRename,
    PasskeyResponse,
    PasswordConfirmation,
    SecurityEventResponse,
    SecurityOverview,
    SessionResponse,
)

router = APIRouter()
staff_only = require_roles(*STAFF_ROLES)
ACTIVITY_LIMIT = 50
REGISTRATION_FAILED = "Passkey-ul nu a putut fi verificat. Încearcă din nou."
CONFIRMATION_FAILED = "Identitatea nu a putut fi confirmată cu acest passkey."


def _session_ref(session_id: str) -> str:
    return hmac.new(
        settings.auth_secret_key.encode(), b"session-ref:" + session_id.encode(), hashlib.sha256
    ).hexdigest()[:32]


async def _active_sessions(db: AsyncSession, user_id: int) -> list[AuthSession]:
    return list(await db.scalars(
        select(AuthSession)
        .where(
            AuthSession.user_id == user_id,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > datetime.now(timezone.utc),
        )
        .order_by(AuthSession.created_at.desc())
    ))


async def _confirmed_until(db: AsyncSession, current: CurrentUser) -> datetime | None:
    session = await db.get(AuthSession, current.session_id, populate_existing=True)
    confirmed = utc(session.reauthenticated_at) if session else None
    if confirmed is None or confirmed + REAUTH_LIFETIME <= datetime.now(timezone.utc):
        return None
    return confirmed + REAUTH_LIFETIME


async def recently_confirmed(
    current: CurrentUser = Depends(staff_only), db: AsyncSession = Depends(get_db)
) -> CurrentUser:
    if await _confirmed_until(db, current) is None:
        raise HTTPException(status_code=403, detail="Confirmă-ți identitatea înainte de această schimbare.")
    return current


async def _mark_confirmed(db: AsyncSession, current: CurrentUser) -> None:
    session = await db.get(AuthSession, current.session_id)
    session.reauthenticated_at = datetime.now(timezone.utc)
    await db.commit()


def _passkey_response(passkey: Passkey) -> PasskeyResponse:
    return PasskeyResponse(
        id=passkey.id,
        label=passkey.label,
        transports=[name for name in passkey.transports.split(",") if name],
        backup_eligible=passkey.backup_eligible,
        backed_up=passkey.backed_up,
        created_at=utc(passkey.created_at),
        last_used_at=utc(passkey.last_used_at),
    )


async def _own_passkey(db: AsyncSession, current: CurrentUser, passkey_id: int) -> Passkey:
    passkey = await db.get(Passkey, passkey_id)
    # Someone else's passkey looks the same as a missing one.
    if passkey is None or passkey.user_id != current.id:
        raise HTTPException(status_code=404, detail="Passkey-ul nu există.")
    return passkey


@router.get("", response_model=SecurityOverview)
async def overview(
    current: CurrentUser = Depends(staff_only), db: AsyncSession = Depends(get_db)
) -> SecurityOverview:
    return SecurityOverview(
        passkeys=[_passkey_response(item) for item in await passkeys.user_passkeys(db, current.id)],
        sessions=[
            SessionResponse(
                ref=_session_ref(session.session_id),
                current=session.session_id == current.session_id,
                method=session.auth_method,
                browser=session.browser_label,
                created_at=utc(session.created_at),
                last_seen_at=utc(session.last_seen_at),
            )
            for session in await _active_sessions(db, current.id)
        ],
        confirmed_until=await _confirmed_until(db, current),
    )


@router.get("/activity", response_model=list[SecurityEventResponse])
async def activity(
    current: CurrentUser = Depends(staff_only), db: AsyncSession = Depends(get_db)
) -> list[SecurityEventResponse]:
    events = await db.scalars(
        select(SecurityEvent)
        .where(SecurityEvent.user_id == current.id)
        .order_by(SecurityEvent.id.desc())
        .limit(ACTIVITY_LIMIT)
    )
    return [
        SecurityEventResponse(
            id=item.id,
            event=item.event,
            method=item.method,
            success=item.success,
            browser=item.browser_label,
            created_at=utc(item.created_at),
        )
        for item in events
    ]


async def _check_second_factor(
    db: AsyncSession,
    request: Request,
    current: CurrentUser,
    user: User,
    payload: PasswordConfirmation,
) -> None:
    """The password alone must not be enough to change or remove the second factor."""
    if payload.method is None or not payload.code:
        raise HTTPException(status_code=400, detail="Introdu și codul de verificare.")
    now = two_factor.utc_now()
    expired = HTTPException(status_code=400, detail="Codul a expirat. Cere unul nou.")
    await two_factor.check_lock(db, user.id, now)
    challenge = None
    if payload.method == "email":
        challenge = await two_factor.find_challenge(db, user.id, "reauth", current.session_id, now)
        if challenge is None or not await two_factor.spend_attempt(db, challenge.token_hash, now):
            raise expired
    if not await two_factor.check_code(db, user, payload.method, payload.code, now, challenge):
        await two_factor.note_failure(db, user.id, now)
        await db.commit()
        raise HTTPException(status_code=400, detail="Codul este incorect sau a expirat.")
    if challenge is not None and not await two_factor.consume_challenge(db, challenge.token_hash):
        await db.rollback()
        raise expired
    await two_factor.clear_failures(db, user.id)
    if payload.method == "recovery":
        await record_event(db, user.id, "recovery_code_used", request=request)
        notify_owner(
            db, user, "Cod de recuperare folosit",
            "Un cod de recuperare a fost folosit pentru a confirma identitatea în contul tău.",
            request=request,
        )


@router.post("/confirm", status_code=status.HTTP_204_NO_CONTENT)
async def confirm_with_password(
    payload: PasswordConfirmation,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    user = await db.get(User, current.id)
    try:
        await check_current_password(db, user, payload.password, datetime.now(timezone.utc))
        if await two_factor.is_enabled(db, user.id):
            await _check_second_factor(db, request, current, user, payload)
    except HTTPException:
        await record_event(db, current.id, "confirm", request=request, method="password", success=False)
        await db.commit()
        raise
    await _mark_confirmed(db, current)


@router.post("/confirm/passkey/options", response_model=CeremonyOptions)
async def confirm_passkey_options(
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> CeremonyOptions:
    ceremony_id, options = await passkeys.authentication_options(
        db, request, "reauth", user_id=current.id, session_id=current.session_id
    )
    return CeremonyOptions(ceremony_id=ceremony_id, public_key=options)


@router.post("/confirm/passkey", status_code=status.HTTP_204_NO_CONTENT)
async def confirm_with_passkey(
    payload: CeremonyResponse,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    try:
        challenge = await passkeys.consume_challenge(
            db, request, payload.ceremony_id, "reauth",
            user_id=current.id, session_id=current.session_id,
        )
        passkey = await passkeys.find_passkey(db, payload.credential)
        if passkey is None or passkey.user_id != current.id:
            raise passkeys.PasskeyRejected("not this account's passkey")
        await passkeys.verify_assertion(db, request, passkey, payload.credential, challenge)
    except passkeys.PasskeyRejected as error:
        await db.rollback()
        await record_event(db, current.id, "confirm", request=request, method="passkey", success=False)
        await db.commit()
        raise HTTPException(status_code=400, detail=CONFIRMATION_FAILED) from error
    await _mark_confirmed(db, current)


@router.post("/passkeys/options", response_model=CeremonyOptions)
async def passkey_options(
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> CeremonyOptions:
    user = await db.get(User, current.id)
    ceremony_id, options = await passkeys.registration_options(db, request, user, current.session_id)
    return CeremonyOptions(ceremony_id=ceremony_id, public_key=options)


@router.post("/passkeys", response_model=PasskeyResponse, status_code=status.HTTP_201_CREATED)
async def add_passkey(
    payload: PasskeyCreate,
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> PasskeyResponse:
    try:
        challenge = await passkeys.consume_challenge(
            db, request, payload.ceremony_id, "register",
            user_id=current.id, session_id=current.session_id,
        )
        passkey = passkeys.verify_registration(request, current.id, payload.label, payload.credential, challenge)
    except passkeys.PasskeyRejected as error:
        raise HTTPException(status_code=400, detail=REGISTRATION_FAILED) from error
    db.add(passkey)
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Acest passkey este deja înregistrat.") from error
    # Counted after the write, which holds SQLite's lock.
    if len(await passkeys.user_passkeys(db, current.id)) > passkeys.MAX_PASSKEYS:
        await db.rollback()
        raise HTTPException(status_code=409, detail=f"Poți avea cel mult {passkeys.MAX_PASSKEYS} passkey-uri.")
    user = await db.get(User, current.id)
    await record_event(db, user.id, "passkey_added", request=request)
    notify_owner(
        db, user, "Passkey adăugat",
        f"Un passkey nou („{passkey.label}”) a fost adăugat contului tău.",
        request=request,
    )
    result = _passkey_response(passkey)
    await db.commit()
    return result


@router.patch("/passkeys/{passkey_id}", response_model=PasskeyResponse)
async def rename_passkey(
    passkey_id: int,
    payload: PasskeyRename,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> PasskeyResponse:
    passkey = await _own_passkey(db, current, passkey_id)
    passkey.label = payload.label
    passkey.updated_at = datetime.now(timezone.utc)
    await record_event(db, current.id, "passkey_renamed", request=request)
    result = _passkey_response(passkey)
    await db.commit()
    return result


@router.delete("/passkeys/{passkey_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_passkey(
    passkey_id: int,
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> None:
    passkey = await _own_passkey(db, current, passkey_id)
    label = passkey.label
    # The password always remains, so this can never lock the account out.
    result = await db.execute(delete(Passkey).where(Passkey.id == passkey.id))
    if not result.rowcount:
        raise HTTPException(status_code=404, detail="Passkey-ul nu există.")
    user = await db.get(User, current.id)
    last = not await passkeys.user_passkeys(db, user.id)
    await record_event(db, user.id, "passkey_removed", request=request)
    notify_owner(
        db, user,
        "Toate passkey-urile au fost eliminate" if last else "Passkey eliminat",
        f"Passkey-ul „{label}” a fost eliminat din contul tău."
        + (" Contul nu mai are niciun passkey; te autentifici cu parola." if last else ""),
        request=request,
    )
    await db.commit()


@router.delete("/sessions/{ref}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(
    ref: str,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    for session in await _active_sessions(db, current.id):
        if hmac.compare_digest(_session_ref(session.session_id).encode(), ref.encode()):
            if session.session_id == current.session_id:
                raise HTTPException(status_code=409, detail="Pentru sesiunea curentă folosește „Deconectare”.")
            session.revoked_at = datetime.now(timezone.utc)
            await record_event(db, current.id, "session_revoked", request=request)
            await db.commit()
            return
    raise HTTPException(status_code=404, detail="Sesiunea nu mai este activă.")


@router.post("/sessions/revoke-others", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_other_sessions(
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> None:
    await revoke_sessions(db, current.id, keep=current.session_id)
    await record_event(db, current.id, "sessions_revoked", request=request)
    await db.commit()
