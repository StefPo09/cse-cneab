from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    SESSION_COOKIE,
    CurrentUser,
    authenticate,
    create_session_token,
    get_current_user,
    validate_request_origin,
)
from app.core.config import settings
from app.core.db import get_db
from app.models.team_member import TeamMember
from app.schemas.auth import LoginRequest, UserResponse

router = APIRouter()


def to_response(user: CurrentUser) -> UserResponse:
    return UserResponse(
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        member_id=user.member_id,
    )


@router.post("/login", response_model=UserResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    validate_request_origin(request)
    account = authenticate(payload.username, payload.password)
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Numele de utilizator sau parola sunt incorecte.",
        )

    member_id = None
    if account.member_name is not None:
        result = await db.execute(
            select(TeamMember.id).where(
                TeamMember.name == account.member_name,
                TeamMember.is_active.is_(True),
            )
        )
        member_id = result.scalar_one_or_none()
        if member_id is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Contul BEx nu este asociat unui membru activ.",
            )

    token = create_session_token(account, member_id)
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
    return UserResponse(
        username=account.username,
        display_name=account.display_name,
        role=account.role,
        member_id=member_id,
    )


@router.get("/me", response_model=UserResponse)
async def get_me(user: CurrentUser = Depends(get_current_user)) -> UserResponse:
    return to_response(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response) -> None:
    validate_request_origin(request)
    response.delete_cookie(
        key=SESSION_COOKIE,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
