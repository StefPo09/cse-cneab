from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field, StringConstraints

from app.core.passwords import MAX_PASSWORD_LENGTH
from app.schemas.auth import SecondFactor

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
CeremonyId = Annotated[str, StringConstraints(min_length=1, max_length=64)]


class CeremonyOptions(BaseModel):
    ceremony_id: str
    public_key: dict[str, Any]


class CeremonyResponse(BaseModel):
    ceremony_id: CeremonyId
    credential: dict[str, Any]


class PasskeyCreate(CeremonyResponse):
    label: Label


class PasskeyRename(BaseModel):
    label: Label


class PasswordConfirmation(BaseModel):
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    # Needed as well when the account uses two-factor sign-in.
    method: SecondFactor | None = None
    code: str | None = Field(default=None, max_length=40)


class PasskeyResponse(BaseModel):
    id: int
    label: str
    transports: list[str]
    backup_eligible: bool
    backed_up: bool
    created_at: datetime
    last_used_at: datetime | None


class SessionResponse(BaseModel):
    """`ref` identifies a session without revealing the value in its cookie."""

    ref: str
    current: bool
    method: str | None
    browser: str | None
    created_at: datetime
    last_seen_at: datetime | None


class SecurityOverview(BaseModel):
    passkeys: list[PasskeyResponse]
    sessions: list[SessionResponse]
    confirmed_until: datetime | None


class SecurityEventResponse(BaseModel):
    id: int
    event: str
    method: str | None
    success: bool
    browser: str | None
    created_at: datetime
