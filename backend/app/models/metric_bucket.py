from datetime import date

from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class MetricBucket(Base):
    """How many measurements of one day fell into one range. No single visit is kept."""

    __tablename__ = "metric_buckets"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    # "api", "db", "vital" or "event".
    kind: Mapped[str] = mapped_column(String(5), primary_key=True)
    # Route template, Web Vital or event name.
    name: Mapped[str] = mapped_column(String(120), primary_key=True)
    # Status class, or page category and device.
    label: Mapped[str] = mapped_column(String(40), primary_key=True)
    release: Mapped[str] = mapped_column(String(40), primary_key=True)
    bucket: Mapped[int] = mapped_column(Integer, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False)
