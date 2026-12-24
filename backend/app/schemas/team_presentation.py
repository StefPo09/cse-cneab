from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TeamPresentationUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=5000)


class TeamPresentationResponse(TeamPresentationUpdate):
    model_config = ConfigDict(from_attributes=True)

    updated_at: datetime
