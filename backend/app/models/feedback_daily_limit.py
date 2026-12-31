from datetime import date

from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class FeedbackDailyLimit(Base):
    """Messages one browser has sent on one Romanian calendar day."""

    __tablename__ = "feedback_daily_limits"

    browser_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    day: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    submissions: Mapped[int] = mapped_column(Integer, nullable=False)
