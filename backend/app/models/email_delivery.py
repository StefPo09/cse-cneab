from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.contact_message import ContactMessage
from app.models.notification import Notification


class EmailDelivery(Base):
    """One e-mail to send, for a notification or a contact message.

    The text is built when it is sent.
    """

    __tablename__ = "email_deliveries"
    __table_args__ = (
        CheckConstraint(
            "(notification_id IS NULL) <> (contact_message_id IS NULL)",
            name="ck_email_deliveries_source",
        ),
        Index("ix_email_deliveries_due", "status", "next_attempt_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    notification_id: Mapped[int | None] = mapped_column(
        ForeignKey("notifications.id", ondelete="CASCADE"), unique=True, nullable=True
    )
    contact_message_id: Mapped[int | None] = mapped_column(
        ForeignKey("contact_messages.id", ondelete="CASCADE"), unique=True, nullable=True
    )
    status: Mapped[str] = mapped_column(String(10), default="pending", nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_error: Mapped[str | None] = mapped_column(String(200), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    notification: Mapped[Notification | None] = relationship()
    contact_message: Mapped[ContactMessage | None] = relationship()
