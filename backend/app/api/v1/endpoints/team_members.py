from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    CurrentUser,
    get_current_user,
    get_optional_current_user,
    require_roles,
    validate_request_origin,
)
from app.core.db import get_db
from app.core.media import check_media_reference
from app.models.team_member import TeamMember
from app.models.user import STAFF_ROLES, User
from app.schemas.team_member import TeamMemberCreate, TeamMemberResponse, TeamMemberUpdate

router = APIRouter()


@router.get("", response_model=list[TeamMemberResponse])
async def list_team_members(
    active_only: bool = False,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TeamMember]:
    statement = select(TeamMember).order_by(TeamMember.display_order, TeamMember.name)
    if active_only or user is None or user.role not in {"admin", "president"}:
        statement = statement.where(TeamMember.is_active.is_(True))
    statement = statement.limit(limit).offset(offset)
    result = await db.execute(statement)
    return list(result.scalars().all())


@router.post("", response_model=TeamMemberResponse, status_code=status.HTTP_201_CREATED)
async def create_team_member(
    payload: TeamMemberCreate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> TeamMember:
    await check_media_reference(db, payload.photo_url, "image")
    member = TeamMember(**payload.model_dump())
    db.add(member)
    await db.commit()
    await db.refresh(member)
    return member


@router.get("/{member_id}", response_model=TeamMemberResponse)
async def get_team_member(
    member_id: int,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> TeamMember:
    member = await db.get(TeamMember, member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="Team member not found")
    if not member.is_active and (user is None or user.role not in {"admin", "president"}):
        raise HTTPException(status_code=404, detail="Team member not found")
    return member


@router.patch("/{member_id}", response_model=TeamMemberResponse)
async def update_team_member(
    member_id: int,
    payload: TeamMemberUpdate,
    request: Request,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TeamMember:
    validate_request_origin(request)
    if user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Nu ai permisiunea necesară.")
    member = await db.get(TeamMember, member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="Team member not found")
    updates = payload.model_dump(exclude_unset=True)
    if user.role == "admin":
        pass
    elif user.role == "president":
        allowed_fields = {"position", "photo_url", "photo_alt", "display_order"}
        if member_id == user.member_id:
            allowed_fields.update(
                {
                    "bio",
                    "responsibilities",
                    "projects",
                    "achievements",
                    "contact_email",
                    "contact_url",
                }
            )
        if not updates or not set(updates).issubset(allowed_fields):
            raise HTTPException(status_code=403, detail="Nu poți modifica aceste date.")
    elif member_id == user.member_id and updates and set(updates).issubset(
        {
            "bio",
            "responsibilities",
            "projects",
            "achievements",
            "contact_email",
            "contact_url",
        }
    ):
        pass
    else:
        raise HTTPException(status_code=403, detail="Poți modifica doar propriul profil.")

    await check_media_reference(db, updates.get("photo_url"), "image")
    for key, value in updates.items():
        setattr(member, key, value)
    await db.commit()
    await db.refresh(member)
    return member


@router.delete("/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_team_member(
    member_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    member = await db.get(TeamMember, member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="Team member not found")
    if await db.scalar(select(User.id).where(User.member_id == member_id)) is not None:
        raise HTTPException(
            status_code=409,
            detail="Membrul are un cont. Dezleagă contul înainte de a șterge profilul.",
        )
    await db.delete(member)
    await db.commit()
