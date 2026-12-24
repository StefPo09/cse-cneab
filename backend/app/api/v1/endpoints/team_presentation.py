from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, require_roles
from app.core.db import get_db
from app.models.team_presentation import TeamPresentation
from app.schemas.team_presentation import (
    TeamPresentationResponse,
    TeamPresentationUpdate,
)

router = APIRouter()


@router.get("", response_model=TeamPresentationResponse)
async def get_team_presentation(db: AsyncSession = Depends(get_db)) -> TeamPresentation:
    presentation = await db.get(TeamPresentation, 1)
    if presentation is None:
        raise HTTPException(status_code=404, detail="Team presentation not found")
    return presentation


@router.put("", response_model=TeamPresentationResponse)
async def update_team_presentation(
    payload: TeamPresentationUpdate,
    user: CurrentUser = Depends(require_roles("admin", "president")),
    db: AsyncSession = Depends(get_db),
) -> TeamPresentation:
    presentation = await db.get(TeamPresentation, 1)
    if presentation is None:
        raise HTTPException(status_code=404, detail="Team presentation not found")
    presentation.title = payload.title
    presentation.description = payload.description
    await db.commit()
    await db.refresh(presentation)
    return presentation
