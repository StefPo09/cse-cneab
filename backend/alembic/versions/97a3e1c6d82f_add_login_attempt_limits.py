"""Add persistent login attempt limits.

Revision ID: 97a3e1c6d82f
Revises: 63d8a204f71c
Create Date: 2026-12-26
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "97a3e1c6d82f"
down_revision: Union[str, Sequence[str], None] = "63d8a204f71c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "login_attempts",
        sa.Column("client_ip_hash", sa.String(length=64), primary_key=True),
        sa.Column("failed_attempts", sa.Integer(), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_login_attempts_window_started_at",
        "login_attempts",
        ["window_started_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_login_attempts_window_started_at", table_name="login_attempts"
    )
    op.drop_table("login_attempts")
