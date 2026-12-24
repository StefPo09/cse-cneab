from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TeamMemberCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    position: str = Field(min_length=1, max_length=150)
    bio: str | None = None
    photo_url: str | None = Field(default=None, max_length=500)
    display_order: int = 0
    is_active: bool = True


class TeamMemberUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    position: str | None = Field(default=None, min_length=1, max_length=150)
    bio: str | None = None
    photo_url: str | None = Field(default=None, max_length=500)
    display_order: int | None = None
    is_active: bool | None = None


class TeamMemberResponse(TeamMemberCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime
