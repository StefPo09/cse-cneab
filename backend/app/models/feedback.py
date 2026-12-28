from datetime import datetime, timedelta

from sqlalchemy import DateTime, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

CLOSED_STATUSES = ("resolved", "archived", "rejected")
# Stated on /confidentialitate; change both together.
RETENTION = timedelta(days=365)


class Feedback(Base):
    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    category: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="new", index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set while the status is a closed one; starts the retention period.
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)

    @property
    def delete_after(self) -> datetime | None:
        return self.closed_at + RETENTION if self.closed_at else None
