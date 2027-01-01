from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.passwords import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH

Role = Literal["admin", "president", "vice_president", "secretary", "user"]


class UserCreate(BaseModel):
    # Left out or blank, it is generated from the names.
    username: str | None = Field(default=None, max_length=150)
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)
    email: EmailStr | None = None
    role: Role
    member_id: int | None = None
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)

    @field_validator("username")
    @classmethod
    def blank_means_generated(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("first_name", "last_name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Câmpul nu poate fi gol.")
        return value.strip()


class UserUpdate(BaseModel):
    username: str | None = Field(default=None, min_length=1, max_length=150)
    first_name: str | None = Field(default=None, min_length=1, max_length=150)
    # May be empty: command-line administrators can have no last name.
    last_name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    role: Role | None = None
    member_id: int | None = None
    is_active: bool | None = None
    receives_contact: bool | None = None

    @field_validator("username")
    @classmethod
    def username_not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Numele de utilizator nu poate fi gol.")
        return value.strip() if value is not None else None


class PasswordReset(BaseModel):
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    username: str
    first_name: str
    last_name: str
    email: str | None
    role: str
    member_id: int | None
    is_active: bool
    must_change_password: bool
    receives_contact: bool


class BanResponse(BaseModel):
    id: str
    banned_at: str | None
    browser: str | None
    username: str | None
