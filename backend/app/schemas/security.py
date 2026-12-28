from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.core.passwords import MAX_PASSWORD_LENGTH
from app.schemas.auth import SecondFactor


class ReauthRequest(BaseModel):
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    method: SecondFactor | None = None
    code: str | None = Field(default=None, max_length=40)


class PasswordOnly(BaseModel):
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class CodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=40)


class TotpStartRequest(BaseModel):
    label: str = Field(min_length=1, max_length=60)

    @field_validator("label")
    @classmethod
    def not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Dă un nume aplicației.")
        return value


class TotpStartResponse(BaseModel):
    id: int
    secret: str
    uri: str
    qr: str


class RecoveryCodesResponse(BaseModel):
    """The plain codes, shown this one time. null when no new set was made."""

    recovery_codes: list[str] | None = None


class PreferredRequest(BaseModel):
    method: Literal["totp", "email"]


class EmailMethod(BaseModel):
    address: str | None
    enabled: bool
    needs_verification: bool
    enabled_at: datetime | None
    last_used_at: datetime | None


class Authenticator(BaseModel):
    id: int
    label: str
    enabled_at: datetime
    last_used_at: datetime | None


class SecurityOverview(BaseModel):
    available: bool
    email_available: bool
    enabled: bool
    email: EmailMethod
    authenticators: list[Authenticator]
    preferred_method: str | None
    recovery_codes_remaining: int
    active_sessions: int
    reauthenticated_until: datetime | None


class SessionInfo(BaseModel):
    id: str
    browser: str | None
    method: str | None
    created_at: datetime
    current: bool


class SecurityEventInfo(BaseModel):
    id: int
    event: str
    outcome: str
    method: str | None
    browser: str | None
    by_admin: bool
    created_at: datetime


class RecoveryRequestCreate(BaseModel):
    reason: str = Field(min_length=10, max_length=500)
    identity_verified: Literal[True]


class RecoveryRequestResult(BaseModel):
    status: Literal["completed", "pending"]


class PendingRecovery(BaseModel):
    id: int
    user_id: int
    requested_by: int | None
    reason: str
    created_at: datetime


class TwoFactorAccounts(BaseModel):
    enabled_user_ids: list[int]
    pending: list[PendingRecovery]
