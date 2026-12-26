"""Add editorial content type to posts.

Revision ID: a83f20d19b6e
Revises: 46a1c8d7e209
Create Date: 2026-12-26
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a83f20d19b6e"
down_revision: Union[str, Sequence[str], None] = "46a1c8d7e209"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "posts",
        sa.Column("post_type", sa.String(length=20), server_default="news", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("posts", "post_type")
