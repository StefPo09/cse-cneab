from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, func, select
from sqlalchemy.orm import Mapped, column_property, mapped_column

from app.core.db import Base


class MediaAsset(Base):
    """One uploaded file. The bytes are in MEDIA_DIR, never in the database."""

    __tablename__ = "media_assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    # The value content stores in its URL field, which is how usage is found.
    url: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    extension: Mapped[str] = mapped_column(String(10), nullable=False)
    # All files of the asset, variants included.
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    widths: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    alt_text: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_decorative: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    uploaded_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


def media_info(url_column):
    """Read-only details of the upload a URL column points to; None for other URLs."""
    return column_property(
        select(
            func.json_object(
                "alt", MediaAsset.alt_text,
                "decorative", MediaAsset.is_decorative,
                "width", MediaAsset.width,
                "height", MediaAsset.height,
                "widths", func.json(MediaAsset.widths),
                type_=JSON,
            )
        )
        .where(MediaAsset.url == url_column)
        .correlate_except(MediaAsset)
        .scalar_subquery()
    )
