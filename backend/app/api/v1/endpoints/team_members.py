from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.team_member import TeamMember
from app.schemas.team_member import TeamMemberCreate, TeamMemberResponse, TeamMemberUpdate

router = APIRouter()


@router.get("", response_model=list[TeamMemberResponse])
async def list_team_members(
    active_only: bool = False,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
) -> list[TeamMember]:
    statement = select(TeamMember).order_by(TeamMember.display_order, TeamMember.name)
    if active_only:
        statement = statement.where(TeamMember.is_active.is_(True))
    statement = statement.limit(limit).offset(offset)
    result = await db.execute(statement)
    return list(result.scalars().all())


@router.post("", response_model=TeamMemberResponse, status_code=status.HTTP_201_CREATED)
async def create_team_member(payload: TeamMemberCreate, db: AsyncSession = Depends(get_db)) -> TeamMember:
    member = TeamMember(**payload.model_dump())
    db.add(member)
    await db.commit()
    await db.refresh(member)
    return member


@router.get("/{member_id}", response_model=TeamMemberResponse)
async def get_team_member(member_id: int, db: AsyncSession = Depends(get_db)) -> TeamMember:
    member = await db.get(TeamMember, member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="Team member not found")
    return member


@router.patch("/{member_id}", response_model=TeamMemberResponse)
async def update_team_member(
    member_id: int,
    payload: TeamMemberUpdate,
    db: AsyncSession = Depends(get_db),
) -> TeamMember:
    member = await db.get(TeamMember, member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="Team member not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(member, key, value)
    await db.commit()
    await db.refresh(member)
    return member


@router.delete("/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_team_member(member_id: int, db: AsyncSession = Depends(get_db)) -> None:
    member = await db.get(TeamMember, member_id)
    if member is None:
        raise HTTPException(status_code=404, detail="Team member not found")
    await db.delete(member)
    await db.commit()
