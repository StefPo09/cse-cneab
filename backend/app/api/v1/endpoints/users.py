"""Account management and login bans. Administrators only."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.core.passwords import hash_password
from app.core.security import record_event
from app.models.team_member import TeamMember
from app.models.user import FIRST_ADMIN_ID, User
from app.schemas.user import (
    AccountResponse,
    BanResponse,
    PasswordReset,
    UserCreate,
    UserUpdate,
)

users_router = APIRouter()
bans_router = APIRouter()
admin_only = require_roles("admin")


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


@users_router.post("", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> User:
    username = payload.username or await suggest_username(
        db, payload.first_name, payload.last_name
    )
    if await find_user(db, username) is not None:
        raise HTTPException(status_code=409, detail="Numele de utilizator există deja.")
    await _check_member(db, payload.member_id)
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
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> User:
    user = await _get_user(db, user_id)
    updates = payload.model_dump(exclude_unset=True)
    for required in ("username", "first_name", "last_name", "role", "is_active"):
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
    previous = (user.role, user.is_active)
    if "email" in updates and updates["email"] != user.email:
        await cancel_reset_links(db, user.id)
    for key, value in updates.items():
        setattr(user, key, value)
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Membrul are deja un cont.") from error
    if user.is_active and (user.role, user.is_active) != previous:
        await _check_limit(db, user.role)
    if updates.get("is_active") is False:
        await end_user_access(db, user.id)
    await db.commit()
    await db.refresh(user)
    return user


@users_router.post("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(
    user_id: int,
    payload: PasswordReset,
    current: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    if user_id == current.id:
        raise HTTPException(status_code=409, detail="Pentru contul tău folosește „Schimbă parola”.")
    user = await _get_user(db, user_id)
    user.password_hash = await hash_password(payload.password)
    user.must_change_password = True
    await end_user_access(db, user.id)
    await record_event(db, user.id, "password_reset_by_admin", actor_id=current.id)
    await db.commit()


@users_router.delete("/{user_id}/passkeys", status_code=status.HTTP_204_NO_CONTENT)
async def remove_passkeys(
    user_id: int,
    request: Request,
    current: CurrentUser = Depends(admin_only),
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
