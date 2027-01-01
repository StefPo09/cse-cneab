from typing import Literal

from pydantic import BaseModel, Field

from app.core.passwords import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)


class UserResponse(BaseModel):
    username: str
    display_name: str
    role: str
    member_id: int | None = None
    must_change_password: bool = False
    # Only from /auth/me: an administrator protected by a password alone.
    second_step_missing: bool = False


class PasswordForgotRequest(BaseModel):
    """A username or an e-mail address."""

    identifier: str = Field(min_length=1, max_length=255)


class PasswordForgotResponse(BaseModel):
    detail: str


class PasswordResetRequest(BaseModel):
    token: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)


SecondFactor = Literal["totp", "email", "recovery"]


class TwoFactorRequired(BaseModel):
    """The password was right; no session exists until the second step."""

    two_factor_required: Literal[True] = True
    methods: list[SecondFactor]


class TwoFactorVerifyRequest(BaseModel):
    method: SecondFactor
    code: str = Field(min_length=1, max_length=40)
