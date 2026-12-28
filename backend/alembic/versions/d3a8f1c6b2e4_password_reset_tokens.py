"""Password reset links.

Revision ID: d3a8f1c6b2e4
Revises: c7e2b9a4d1f8
Create Date: 2026-12-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d3a8f1c6b2e4"
down_revision: Union[str, Sequence[str], None] = "c7e2b9a4d1f8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "password_reset_tokens",
        sa.Column("token_hash", sa.String(length=64), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])


def downgrade() -> None:
    op.drop_table("password_reset_tokens")
