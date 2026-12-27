from datetime import datetime

from sqlalchemy import DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class LoginIpDelay(Base):
    __tablename__ = "login_ip_delays"

    ip_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    failures: Mapped[int] = mapped_column(Integer, nullable=False)
    last_failure_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    delayed_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
