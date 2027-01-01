from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, Computed, DateTime, ForeignKey, String, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

STAFF_ROLES = ("admin", "president", "vice_president", "secretary")
ROLES = (*STAFF_ROLES, "user")

# The first account is always an active administrator.
FIRST_ADMIN_ID = 1


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "id <> 1 OR (role = 'admin' AND is_active = 1)", name="ck_users_first_admin"
        ),
    )
    # Reads generated values back on insert; a lazy load would fail under asyncio.
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), Computed("'user_' || id", persisted=False))
    username: Mapped[str] = mapped_column(String(150), nullable=False)
    # Case-folded in Python: SQLite's own case folding only handles ASCII.
    username_key: Mapped[str] = mapped_column(String(150), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    first_name: Mapped[str] = mapped_column(String(150), nullable=False)
    last_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    role: Mapped[str] = mapped_column(String(20), ForeignKey("roles.code"), nullable=False)
    member_id: Mapped[int | None] = mapped_column(
        ForeignKey("team_members.id", ondelete="RESTRICT"), nullable=True, unique=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # For vice-presidents: told about contact form messages. The administrator,
    # the president and the secretary always are.
    receives_contact: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    @property
    def display_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()
