"""Setting up and removing the signed-in person's second factor.

Identity confirmation, sessions and history are shared with passkeys, in security.py.
"""

from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
import pyotp
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.security import recently_confirmed, staff_only
from app.core import email, two_factor
from app.core.accounts import revoke_sessions
from app.core.auth import CurrentUser, browser_identifier_hash
from app.core.db import get_db
from app.core.login_delay import client_ip_key
from app.core.security import check_current_password, notify_owner, record_event, utc as aware
from app.models.two_factor import TotpCredential, TwoFactorSettings
from app.models.user import User
from app.schemas.two_factor import (
    Authenticator,
    CodeRequest,
    EmailMethod,
    PasswordOnly,
    PreferredRequest,
    RecoveryCodesResponse,
    TotpStartRequest,
    TotpStartResponse,
    TwoFactorStatus,
)

router = APIRouter()


def _limits(request: Request) -> dict[str, str]:
    return {
        "browser_hash": browser_identifier_hash(request.state.browser_id),
        "ip_hash": client_ip_key(request, b"two-factor-send-ip:"),
    }


async def _changed(
    db: AsyncSession,
    request: Request,
    current: CurrentUser,
    event: str,
    title: str,
    message: str,
    now: datetime,
    method: str | None = None,
) -> None:
    """Every security-sensitive change is logged, reported and ends other sessions."""
    user = await db.get(User, current.id)
    row = await db.get(TwoFactorSettings, current.id)
    if row is not None:
        row.updated_at = now
    await record_event(db, current.id, event, request=request, method=method)
    notify_owner(db, user, title, message, request=request)
    await revoke_sessions(db, current.id, keep=current.session_id)


async def _check_new_code(
    db: AsyncSession, request: Request, current: CurrentUser, method: str, now: datetime
) -> None:
    """A wrong code during setup counts towards the account's limit."""
    await two_factor.note_failure(db, current.id, now)
    await record_event(db, current.id, "setup", request=request, method=method, success=False)
    await db.commit()
    raise HTTPException(status_code=400, detail="Codul este incorect sau a expirat.")


@router.get("", response_model=TwoFactorStatus)
async def get_status(
    current: CurrentUser = Depends(staff_only), db: AsyncSession = Depends(get_db)
) -> TwoFactorStatus:
    user = await db.get(User, current.id)
    row = await db.get(TwoFactorSettings, current.id)
    credentials = await two_factor.authenticators(db, current.id)
    email_on = bool(row and row.email_enabled_at)
    return TwoFactorStatus(
        available=two_factor.configured(),
        email_available=email.configuration_problem() is None,
        enabled=email_on or bool(credentials),
        email=EmailMethod(
            address=user.email,
            enabled=email_on,
            needs_verification=email_on and not two_factor.email_usable(row, user),
            enabled_at=aware(row.email_enabled_at) if row else None,
            last_used_at=aware(row.email_last_used_at) if row else None,
        ),
        authenticators=[
            Authenticator(
                id=item.id,
                label=item.label,
                enabled_at=aware(item.confirmed_at),
                last_used_at=aware(item.last_used_at),
            )
            for item in credentials
        ],
        preferred_method=row.preferred_method if row else None,
        recovery_codes_remaining=await two_factor.remaining_recovery_codes(db, current.id),
    )


@router.post("/confirm-code", status_code=status.HTTP_202_ACCEPTED)
async def send_reauth_code(
    payload: PasswordOnly,
    request: Request,
    background_tasks: BackgroundTasks,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = two_factor.utc_now()
    user = await db.get(User, current.id)
    await check_current_password(db, user, payload.password, now)
    if not two_factor.email_usable(await db.get(TwoFactorSettings, user.id), user):
        raise HTTPException(status_code=409, detail="Codurile pe e-mail nu sunt disponibile pentru acest cont.")
    _, challenge = await two_factor.create_challenge(db, user.id, "reauth", current.session_id, now)
    address, code = await two_factor.issue_email_code(db, user, challenge, now, **_limits(request))
    await db.commit()
    background_tasks.add_task(two_factor.send_code_email, address, code)


@router.post("/email/start", status_code=status.HTTP_202_ACCEPTED)
async def start_email(
    request: Request,
    background_tasks: BackgroundTasks,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = two_factor.utc_now()
    user = await db.get(User, current.id)
    if two_factor.email_usable(await db.get(TwoFactorSettings, user.id), user):
        raise HTTPException(status_code=409, detail="Codurile pe e-mail sunt deja active.")
    _, challenge = await two_factor.create_challenge(db, user.id, "email_setup", current.session_id, now)
    address, code = await two_factor.issue_email_code(db, user, challenge, now, **_limits(request))
    await db.commit()
    background_tasks.add_task(two_factor.send_code_email, address, code)


@router.post("/email/confirm", response_model=RecoveryCodesResponse)
async def confirm_email(
    payload: CodeRequest,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> RecoveryCodesResponse:
    now = two_factor.utc_now()
    user = await db.get(User, current.id)
    await two_factor.check_lock(db, user.id, now)
    expired = HTTPException(status_code=400, detail="Codul a expirat. Cere unul nou.")
    challenge = await two_factor.find_challenge(db, user.id, "email_setup", current.session_id, now)
    if challenge is None or not await two_factor.spend_attempt(db, challenge.token_hash, now):
        raise expired
    challenge = await two_factor.find_challenge(db, user.id, "email_setup", current.session_id, now)
    if challenge is None:
        raise expired
    if not two_factor.email_code_matches(challenge, user, payload.code.strip(), now):
        await _check_new_code(db, request, current, "email", now)
    first = not await two_factor.is_enabled(db, user.id)
    if not await two_factor.consume_challenge(db, challenge.token_hash):
        await db.rollback()
        raise expired
    row = await two_factor.get_settings(db, user.id, now)
    row.email_address = user.email
    row.email_enabled_at = now
    row.preferred_method = row.preferred_method or "email"
    codes = await two_factor.new_recovery_codes(db, user.id, now) if first else None
    await two_factor.clear_failures(db, user.id)
    await _changed(
        db, request, current, "email_2fa_enabled", "Verificare pe e-mail activată",
        "Autentificarea cu cod pe e-mail a fost activată pentru contul tău.", now, "email",
    )
    await db.commit()
    return RecoveryCodesResponse(recovery_codes=codes)


async def _require_other_method(db: AsyncSession, user: User, *, without: int | str) -> None:
    """Removing the last way in is only possible by turning two-factor off."""
    others = [item for item in await two_factor.authenticators(db, user.id) if item.id != without]
    by_email = without != "email" and two_factor.email_usable(await db.get(TwoFactorSettings, user.id), user)
    if not others and not by_email:
        raise HTTPException(
            status_code=409,
            detail="Aceasta este ultima metodă utilizabilă. Folosește „Dezactivează autentificarea în doi pași”.",
        )


@router.delete("/email", status_code=status.HTTP_204_NO_CONTENT)
async def remove_email(
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = two_factor.utc_now()
    user = await db.get(User, current.id)
    row = await db.get(TwoFactorSettings, user.id)
    if row is None or row.email_enabled_at is None:
        raise HTTPException(status_code=404, detail="Codurile pe e-mail nu sunt active.")
    await _require_other_method(db, user, without="email")
    row.email_address = row.email_enabled_at = row.email_last_used_at = None
    if row.preferred_method == "email":
        row.preferred_method = "totp"
    await _changed(
        db, request, current, "email_2fa_disabled", "Verificare pe e-mail dezactivată",
        "Autentificarea cu cod pe e-mail a fost dezactivată pentru contul tău.", now, "email",
    )
    await db.commit()


@router.post("/totp/start", response_model=TotpStartResponse)
async def start_totp(
    payload: TotpStartRequest,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> TotpStartResponse:
    now = two_factor.utc_now()
    secret = pyotp.random_base32()
    encrypted = two_factor.encrypt_secret(secret)
    # Only one unconfirmed enrolment at a time.
    await db.execute(delete(TotpCredential).where(
        TotpCredential.user_id == current.id, TotpCredential.confirmed_at.is_(None)
    ))
    if len(await two_factor.authenticators(db, current.id)) >= two_factor.MAX_AUTHENTICATORS:
        raise HTTPException(status_code=409, detail="Ai deja numărul maxim de aplicații de autentificare.")
    credential = TotpCredential(
        user_id=current.id, label=payload.label, secret_encrypted=encrypted, created_at=now
    )
    db.add(credential)
    await db.commit()
    uri, qr = two_factor.provisioning(secret, current.username)
    return TotpStartResponse(id=credential.id, secret=secret, uri=uri, qr=qr)


async def _own_credential(db: AsyncSession, current: CurrentUser, credential_id: int) -> TotpCredential:
    credential = await db.get(TotpCredential, credential_id)
    if credential is None or credential.user_id != current.id:
        raise HTTPException(status_code=404, detail="Înrolarea nu există.")
    return credential


@router.post("/totp/{credential_id}/confirm", response_model=RecoveryCodesResponse)
async def confirm_totp(
    credential_id: int,
    payload: CodeRequest,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> RecoveryCodesResponse:
    now = two_factor.utc_now()
    await two_factor.check_lock(db, current.id, now)
    credential = await _own_credential(db, current, credential_id)
    if (
        credential.confirmed_at is not None
        or aware(credential.created_at) <= now - two_factor.PENDING_TOTP_LIFETIME
    ):
        raise HTTPException(status_code=400, detail="Înrolarea a expirat. Începe din nou.")
    step = two_factor.matching_step(
        two_factor.decrypt_secret(credential.secret_encrypted), payload.code.replace(" ", ""), now
    )
    if step is None:
        await _check_new_code(db, request, current, "totp", now)
    first = not await two_factor.is_enabled(db, current.id)
    credential.confirmed_at = now
    credential.last_step = step
    row = await two_factor.get_settings(db, current.id, now)
    row.preferred_method = row.preferred_method or "totp"
    codes = await two_factor.new_recovery_codes(db, current.id, now) if first else None
    await two_factor.clear_failures(db, current.id)
    await _changed(
        db, request, current, "authenticator_added", "Aplicație de autentificare adăugată",
        f"Aplicația „{credential.label}” a fost adăugată în contul tău.", now, "totp",
    )
    await db.commit()
    return RecoveryCodesResponse(recovery_codes=codes)


@router.delete("/totp/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_totp(
    credential_id: int,
    request: Request,
    current: CurrentUser = Depends(staff_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = two_factor.utc_now()
    credential = await _own_credential(db, current, credential_id)
    if credential.confirmed_at is None:  # cancelling a setup changes nothing
        await db.delete(credential)
        await db.commit()
        return
    await recently_confirmed(current, db)
    user = await db.get(User, current.id)
    await _require_other_method(db, user, without=credential.id)
    label = credential.label
    await db.delete(credential)
    row = await two_factor.get_settings(db, user.id, now)
    if row.preferred_method == "totp" and len(await two_factor.authenticators(db, user.id)) == 0:
        row.preferred_method = "email"
    await _changed(
        db, request, current, "authenticator_removed", "Aplicație de autentificare eliminată",
        f"Aplicația „{label}” a fost eliminată din contul tău.", now, "totp",
    )
    await db.commit()


@router.put("/preferred", status_code=status.HTTP_204_NO_CONTENT)
async def set_preferred(
    payload: PreferredRequest,
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = two_factor.utc_now()
    user = await db.get(User, current.id)
    if payload.method not in await two_factor.usable_methods(db, user):
        raise HTTPException(status_code=409, detail="Metoda aleasă nu este activă.")
    row = await two_factor.get_settings(db, user.id, now)
    row.preferred_method, row.updated_at = payload.method, now
    await record_event(db, user.id, "preferred_method_changed", request=request, method=payload.method)
    await db.commit()


@router.post("/recovery-codes", response_model=RecoveryCodesResponse)
async def regenerate_recovery_codes(
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> RecoveryCodesResponse:
    now = two_factor.utc_now()
    if not await two_factor.is_enabled(db, current.id):
        raise HTTPException(status_code=409, detail="Autentificarea în doi pași nu este activă.")
    codes = await two_factor.new_recovery_codes(db, current.id, now)
    await _changed(
        db, request, current, "recovery_codes_regenerated", "Coduri de recuperare noi",
        "Au fost generate coduri de recuperare noi; cele vechi nu mai funcționează.", now,
    )
    await db.commit()
    return RecoveryCodesResponse(recovery_codes=codes)


@router.post("/disable", status_code=status.HTTP_204_NO_CONTENT)
async def disable(
    request: Request,
    current: CurrentUser = Depends(recently_confirmed),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = two_factor.utc_now()
    if not await two_factor.is_enabled(db, current.id):
        raise HTTPException(status_code=409, detail="Autentificarea în doi pași nu este activă.")
    await two_factor.remove_all(db, current.id)
    await _changed(
        db, request, current, "two_factor_disabled", "Autentificare în doi pași dezactivată",
        "Autentificarea în doi pași a fost dezactivată pentru contul tău.", now,
    )
    await db.commit()
