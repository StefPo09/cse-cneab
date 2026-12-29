from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

FaqCategory = Literal["about", "bex", "events", "feedback", "elections", "documents"]
FaqStatus = Literal["draft", "published", "archived"]


class FaqCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    question: str = Field(min_length=1, max_length=300)
    answer: str = Field(min_length=1, max_length=5000)
    category: FaqCategory
    display_order: int = Field(default=0, ge=0, le=10000)
    status: FaqStatus = "draft"


class FaqUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    question: str | None = Field(default=None, min_length=1, max_length=300)
    answer: str | None = Field(default=None, min_length=1, max_length=5000)
    category: FaqCategory | None = None
    display_order: int | None = Field(default=None, ge=0, le=10000)
    status: FaqStatus | None = None

    @model_validator(mode="after")
    def reject_nulls(self) -> "FaqUpdate":
        if any(getattr(self, name) is None for name in self.model_fields_set):
            raise ValueError("fields may be left out, but not set to null")
        return self


class FaqResponse(FaqCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime
