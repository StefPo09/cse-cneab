from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class KnownBrowser(Base):
    __tablename__ = "known_browsers"

    browser_id_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    last_login_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
