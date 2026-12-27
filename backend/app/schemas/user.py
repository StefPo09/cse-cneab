from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.passwords import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH

Role = Literal["admin", "president", "vice_president", "secretary"]


class UserCreate(BaseModel):
    username: str = Field(min_length=1, max_length=150)
    display_name: str = Field(min_length=1, max_length=150)
    email: EmailStr | None = None
    role: Role
    member_id: int | None = None
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)

    @field_validator("username", "display_name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Câmpul nu poate fi gol.")
        return value.strip()


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=150)
    email: EmailStr | None = None
    role: Role | None = None
    member_id: int | None = None
    is_active: bool | None = None


class PasswordReset(BaseModel):
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    display_name: str
    email: str | None
    role: str
    member_id: int | None
    is_active: bool
    must_change_password: bool


class BanResponse(BaseModel):
    id: str
    banned_at: str | None
    browser: str | None
    username: str | None
