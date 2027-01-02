from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class PollOptionCreate(BaseModel):
    text: str = Field(min_length=1, max_length=300)


class PollOptionResponse(PollOptionCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vote_count: int


def _to_utc(value: datetime | None) -> datetime | None:
    return None if value is None else _as_utc(value)


class PollCreate(BaseModel):
    _utc_times = field_validator("opens_at", "closes_at", check_fields=False)(_to_utc)

    question: str = Field(min_length=1, max_length=300)
    description: str | None = None
    status: str = Field(default="draft", pattern=r"^(draft|open|closed|archived)$")
    opens_at: datetime | None = None
    closes_at: datetime | None = None
    options: list[PollOptionCreate] = Field(min_length=2, max_length=20)

    @model_validator(mode="after")
    def validate_dates(self):
        if (
            self.opens_at
            and self.closes_at
            and _as_utc(self.closes_at) < _as_utc(self.opens_at)
        ):
            raise ValueError("closes_at must be after opens_at")
        return self


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


class PollUpdate(BaseModel):
    _utc_times = field_validator("opens_at", "closes_at", check_fields=False)(_to_utc)

    question: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = None
    status: str | None = Field(default=None, pattern=r"^(draft|open|closed|archived)$")
    opens_at: datetime | None = None
    closes_at: datetime | None = None


class PollResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question: str
    description: str | None
    status: str
    opens_at: datetime | None
    closes_at: datetime | None
    created_at: datetime
    has_voted: bool = False
    voted_option_id: int | None = None
    options: list[PollOptionResponse]

    # SQLite drops the zone of the UTC times it stores. Without it a browser
    # reads them as local time, and each save in the panel would move them.
    @field_validator("opens_at", "closes_at", "created_at")
    @classmethod
    def mark_utc(cls, value: datetime | None) -> datetime | None:
        return _to_utc(value)
