"""Account management and login bans. Administrators only.

Changes that decide who can get into an account need a recent confirmation of
identity, so that a stolen session cannot take accounts over.
"""

import logging

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.security import recently_confirmed
from app.core import email as mailer
from app.core import two_factor
from app.core.accounts import (
    RoleLimitError,
    cancel_reset_links,
    check_role_limit,
    end_user_access,
    find_user,
    list_bans,
    remove_ban,
    suggest_username,
    username_key,
)
from app.core.auth import CurrentUser, require_roles
from app.core.db import get_db
from app.core.passkeys import remove_all_passkeys
from app.core.passwords import hash_password, password_weakness
from app.core.recovery import FORMER_ADMIN_PERIOD, REQUEST_LIFETIME, reset_two_factor
from app.core.security import notify_owner, record_event, utc as aware
from app.models.security_event import SecurityEvent
from app.models.team_member import TeamMember
from app.models.two_factor import AccountRecoveryRequest, TotpCredential, TwoFactorSettings
from app.models.user import FIRST_ADMIN_ID, User
from app.schemas.user import (
    AccountResponse,
    BanResponse,
    PasswordReset,
    UserCreate,
    UserUpdate,
)
from app.schemas.two_factor import (
    PendingRecovery,
    RecoveryRequestCreate,
    RecoveryRequestResult,
    TwoFactorAccounts,
)

logger = logging.getLogger(__name__)
users_router = APIRouter()
bans_router = APIRouter()
admin_only = require_roles("admin")
# The other fields of an account do not affect who can sign in or what they may do.
ACCESS_FIELDS = ("username", "email", "role", "is_active", "member_id")


async def _get_user(db: AsyncSession, user_id: int) -> User:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Contul nu există.")
    return user


async def _check_limit(db: AsyncSession, role: str) -> None:
    try:
        await check_role_limit(db, role)
    except RoleLimitError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail=str(error)) from error


async def _check_member(db: AsyncSession, member_id: int | None, user_id: int | None = None) -> None:
    if member_id is None:
        return
    if await db.get(TeamMember, member_id) is None:
        raise HTTPException(status_code=422, detail="Membrul ales nu există.")
    linked = await db.scalar(select(User.id).where(User.member_id == member_id))
    if linked is not None and linked != user_id:
        raise HTTPException(status_code=409, detail="Membrul are deja un cont.")


@users_router.get("", response_model=list[AccountResponse])
async def list_users(
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> list[User]:
    return list(await db.scalars(select(User).order_by(User.id)))


async def admin_reauthenticated(
    current: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    return await recently_confirmed(current, db)


async def _pending(db: AsyncSession) -> list[AccountRecoveryRequest]:
    now = two_factor.utc_now()
    return list(await db.scalars(
        select(AccountRecoveryRequest)
        .where(
            AccountRecoveryRequest.status == "pending",
            AccountRecoveryRequest.created_at > now - REQUEST_LIFETIME,
        )
        .order_by(AccountRecoveryRequest.id)
    ))


@users_router.get("/two-factor", response_model=TwoFactorAccounts)
async def two_factor_accounts(
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> TwoFactorAccounts:
    enabled = set(await db.scalars(
        select(TotpCredential.user_id).where(TotpCredential.confirmed_at.is_not(None))
    ))
    enabled |= set(await db.scalars(
        select(TwoFactorSettings.user_id).where(TwoFactorSettings.email_enabled_at.is_not(None))
    ))
    return TwoFactorAccounts(
        enabled_user_ids=sorted(enabled),
        pending=[
            PendingRecovery(
                id=item.id, user_id=item.user_id, requested_by=item.requested_by,
                reason=item.reason, created_at=aware(item.created_at),
            )
            for item in await _pending(db)
        ],
    )


@users_router.post("/{user_id}/two-factor-recovery", response_model=RecoveryRequestResult)
async def request_two_factor_recovery(
    user_id: int,
    payload: RecoveryRequestCreate,
    current: CurrentUser = Depends(admin_reauthenticated),
    db: AsyncSession = Depends(get_db),
) -> RecoveryRequestResult:
    """An administrator's account needs a second administrator to approve."""
    if user_id == current.id:
        raise HTTPException(status_code=409, detail="Nu îți poți recupera singur contul.")
    user = await _get_user(db, user_id)
    if not await two_factor.is_enabled(db, user.id):
        raise HTTPException(status_code=409, detail="Contul nu folosește autentificarea în doi pași.")
    if any(item.user_id == user.id for item in await _pending(db)):
        raise HTTPException(status_code=409, detail="Există deja o cerere în așteptare pentru acest cont.")
    now = two_factor.utc_now()
    record = AccountRecoveryRequest(
        user_id=user.id, requested_by=current.id, reason=payload.reason,
        status="pending", created_at=now,
    )
    db.add(record)
    await record_event(db, user.id, "admin_recovery_requested", actor_id=current.id)
    was_admin = await db.scalar(
        select(SecurityEvent.id).where(
            SecurityEvent.user_id == user.id,
            SecurityEvent.event == "admin_role_removed",
            SecurityEvent.created_at > now - FORMER_ADMIN_PERIOD,
        ).limit(1)
    )
    if user.role != "admin" and was_admin is None:
        await reset_two_factor(db, user, now, record)
        await db.commit()
        return RecoveryRequestResult(status="completed")
    others = await db.scalars(select(User).where(
        User.role == "admin", User.is_active.is_(True), User.id != current.id
    ))
    for admin in others.all():
        notify_owner(
            db, admin, "Recuperare de cont care așteaptă aprobare",
            f"Resetarea verificării în doi pași pentru „{user.username}” are nevoie de aprobare.",
        )
    await db.commit()
    return RecoveryRequestResult(status="pending")


async def _get_pending(db: AsyncSession, request_id: int) -> AccountRecoveryRequest:
    for item in await _pending(db):
        if item.id == request_id:
            return item
    raise HTTPException(status_code=404, detail="Cererea nu există sau a expirat.")


@users_router.post("/two-factor-recoveries/{request_id}/approve", status_code=status.HTTP_204_NO_CONTENT)
async def approve_two_factor_recovery(
    request_id: int,
    current: CurrentUser = Depends(admin_reauthenticated),
    db: AsyncSession = Depends(get_db),
) -> None:
    record = await _get_pending(db, request_id)
    if current.id in (record.requested_by, record.user_id):
        raise HTTPException(status_code=403, detail="Aprobarea trebuie dată de alt administrator.")
    user = await _get_user(db, record.user_id)
    await reset_two_factor(db, user, two_factor.utc_now(), record, approved_by=current.id)
    await db.commit()


@users_router.delete("/two-factor-recoveries/{request_id}", status_code=status.HTTP_204_NO_CONTENT)
async def reject_two_factor_recovery(
    request_id: int,
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    record = await _get_pending(db, request_id)
    record.status, record.resolved_at = "rejected", two_factor.utc_now()
    await db.commit()


@users_router.post("", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    _: CurrentUser = Depends(admin_reauthenticated),
    db: AsyncSession = Depends(get_db),
) -> User:
    username = payload.username or await suggest_username(
        db, payload.first_name, payload.last_name
    )
    if await find_user(db, username) is not None:
        raise HTTPException(status_code=409, detail="Numele de utilizator există deja.")
    await _check_member(db, payload.member_id)
    if weakness := password_weakness(payload.password, username):
        raise HTTPException(status_code=422, detail=weakness)
    user = User(
        username=username,
        username_key=username_key(username),
        password_hash=await hash_password(payload.password),
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=payload.email,
        role=payload.role,
        member_id=payload.member_id,
        must_change_password=True,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Contul există deja.") from error
    await _check_limit(db, user.role)
    await db.commit()
    await db.refresh(user)
    return user


@users_router.patch("/{user_id}", response_model=AccountResponse)
async def update_user(
    user_id: int,
    payload: UserUpdate,
    background_tasks: BackgroundTasks,
    current: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> User:
    user = await _get_user(db, user_id)
    updates = payload.model_dump(exclude_unset=True)
    # The panel sends the whole form, so only a different value counts.
    if any(key in updates and updates[key] != getattr(user, key) for key in ACCESS_FIELDS):
        await recently_confirmed(current, db)
    required_fields = ("username", "first_name", "last_name", "role", "is_active", "receives_contact")
    for required in required_fields:
        if required in updates and updates[required] is None:
            raise HTTPException(status_code=422, detail=f"Câmpul {required} nu poate fi gol.")
    if "member_id" in updates:
        await _check_member(db, updates["member_id"], user_id)
    if "username" in updates:
        new_username = updates.pop("username")
        existing = await find_user(db, new_username)
        if existing is not None and existing.id != user.id:
            raise HTTPException(status_code=409, detail="Numele de utilizator există deja.")
        user.username = new_username
        user.username_key = username_key(new_username)
    if user.id == FIRST_ADMIN_ID and (
        updates.get("role", "admin") != "admin" or updates.get("is_active", True) is False
    ):
        raise HTTPException(
            status_code=409,
            detail="Primul cont rămâne mereu administrator activ.",
        )
    role = updates.get("role", user.role)
    if updates.get("receives_contact") and role != "vice_president":
        raise HTTPException(
            status_code=422,
            detail="Doar vicepreședinții pot fi aleși pentru mesajele de contact.",
        )
    if role != "vice_president":
        updates["receives_contact"] = False
    previous = (user.role, user.is_active)
    old_email_to_warn = None
    if "email" in updates and updates["email"] != user.email:
        await cancel_reset_links(db, user.id)
        # Whoever had the address hears about it, even if they made the change.
        old_email_to_warn = user.email
        row = await db.get(TwoFactorSettings, user.id)
        if row is not None and row.email_enabled_at is not None:
            # Codes stop until the new address is verified by the owner.
            await record_event(db, user.id, "email_changed", actor_id=current.id)
            notify_owner(
                db, user, "Adresa de e-mail a contului a fost schimbată",
                "Codurile de autentificare pe e-mail sunt suspendate până verifici adresa nouă "
                "din secțiunea „Securitate”.",
            )
    for key, value in updates.items():
        setattr(user, key, value)
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Membrul are deja un cont.") from error
    if previous[0] == "admin" and user.role != "admin":
        # Remembered, so that demoting an administrator does not skip the second approval.
        await record_event(db, user.id, "admin_role_removed", actor_id=current.id)
    if user.is_active and (user.role, user.is_active) != previous:
        await _check_limit(db, user.role)
    if updates.get("is_active") is False:
        await end_user_access(db, user.id)
    if user.id != current.id and user.role != previous[0]:
        notify_owner(
            db, user, "Rolul contului a fost schimbat",
            "Un administrator a schimbat rolul contului tău.",
        )
    await db.commit()
    await db.refresh(user)
    if old_email_to_warn and mailer.configuration_problem() is None:
        background_tasks.add_task(_warn_old_address, old_email_to_warn)
    return user


def _warn_old_address(address: str) -> None:
    try:
        mailer.send_email(
            address,
            subject="Adresa contului CȘE CNEAB a fost schimbată",
            message="Această adresă nu mai este legată de contul tău. Dacă nu știai de schimbare, "
            "anunță administratorul platformei.",
        )
    except (mailer.EmailFailed, mailer.EmailNotConfigured):
        logger.error("The notice about a changed account address could not be sent.")


@users_router.post("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(
    user_id: int,
    payload: PasswordReset,
    current: CurrentUser = Depends(admin_reauthenticated),
    db: AsyncSession = Depends(get_db),
) -> None:
    if user_id == current.id:
        raise HTTPException(status_code=409, detail="Pentru contul tău folosește „Schimbă parola”.")
    user = await _get_user(db, user_id)
    if weakness := password_weakness(payload.password, user.username):
        raise HTTPException(status_code=422, detail=weakness)
    user.password_hash = await hash_password(payload.password)
    user.must_change_password = True
    await end_user_access(db, user.id)
    await record_event(db, user.id, "password_reset_by_admin", actor_id=current.id)
    notify_owner(
        db, user, "Parola a fost resetată de un administrator",
        "Un administrator ți-a setat o parolă temporară și a închis sesiunile contului tău.",
    )
    await db.commit()


@users_router.delete("/{user_id}/passkeys", status_code=status.HTTP_204_NO_CONTENT)
async def remove_passkeys(
    user_id: int,
    request: Request,
    current: CurrentUser = Depends(admin_reauthenticated),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Recovery for someone who lost their passkeys. Their password still works."""
    if user_id == current.id:
        raise HTTPException(status_code=409, detail="Pentru contul tău folosește secțiunea „Securitate”.")
    user = await _get_user(db, user_id)
    if not await remove_all_passkeys(db, user, actor_id=current.id, request=request):
        raise HTTPException(status_code=404, detail="Contul nu are passkey-uri.")
    await db.commit()


@bans_router.get("", response_model=list[BanResponse])
async def list_login_bans(
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> list[BanResponse]:
    return [
        BanResponse(
            id=attempt.browser_id_hash,
            banned_at=attempt.banned_at.isoformat() + ("" if attempt.banned_at.tzinfo else "+00:00")
            if attempt.banned_at
            else None,
            browser=attempt.browser_label,
            username=username,
        )
        for attempt, username in await list_bans(db)
    ]


@bans_router.delete("/{ban_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unban(
    ban_id: str,
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    if not await remove_ban(db, ban_id):
        raise HTTPException(status_code=404, detail="Blocarea nu există.")
    await db.commit()
