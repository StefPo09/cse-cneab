from datetime import datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)


class FeedbackCreate(BaseModel):
    name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    category: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=5000)

    @field_validator("name", "email", "phone", mode="before")
    @classmethod
    def blank_optional_fields_to_none(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @model_validator(mode="after")
    def validate_complaint_contact(self) -> "FeedbackCreate":
        if self.category == "sesizare" and (
            not self.name or not (self.email or self.phone)
        ):
            raise ValueError(
                "Pentru o sesizare, completează numele și adresa de e-mail sau numărul de telefon."
            )
        return self


class FeedbackUpdate(BaseModel):
    status: str = Field(pattern=r"^(new|reviewed|resolved|archived|rejected)$")


class FeedbackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str | None
    email: str | None
    phone: str | None
    category: str
    message: str
    status: str
    created_at: datetime
    closed_at: datetime | None
    # When the app will delete the message; null while it is open.
    delete_after: datetime | None
