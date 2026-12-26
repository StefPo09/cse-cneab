"""Add hashed feedback submission rate limits.

Revision ID: 28b5d9e42f61
Revises: 97a3e1c6d82f
Create Date: 2026-12-26
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "28b5d9e42f61"
down_revision: Union[str, Sequence[str], None] = "97a3e1c6d82f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "feedback_rate_limits",
        sa.Column("client_ip_hash", sa.String(length=64), primary_key=True),
        sa.Column("submission_count", sa.Integer(), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_feedback_rate_limits_window_started_at",
        "feedback_rate_limits",
        ["window_started_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_feedback_rate_limits_window_started_at",
        table_name="feedback_rate_limits",
    )
    op.drop_table("feedback_rate_limits")
