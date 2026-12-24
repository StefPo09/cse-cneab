from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class FeedbackCreate(BaseModel):
    name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    category: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1)


class FeedbackUpdate(BaseModel):
    status: str = Field(pattern=r"^(new|reviewed|resolved|archived)$")


class FeedbackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str | None
    email: str | None
    category: str
    message: str
    status: str
    created_at: datetime
