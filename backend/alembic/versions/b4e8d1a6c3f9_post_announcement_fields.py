"""Add category, tags, pinning and expiry to posts.

Revision ID: b4e8d1a6c3f9
Revises: f8c2a6d9e413
Create Date: 2026-12-28
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "b4e8d1a6c3f9"
down_revision: str | None = "f8c2a6d9e413"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("posts", sa.Column("category", sa.String(length=20), server_default="general", nullable=False))
    op.add_column("posts", sa.Column("tags", sa.JSON(), server_default=sa.text("'[]'"), nullable=False))
    op.add_column("posts", sa.Column("is_pinned", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("posts", sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("posts", sa.Column("content_updated_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    for column in ("content_updated_at", "expires_at", "is_pinned", "tags", "category"):
        op.drop_column("posts", column)
