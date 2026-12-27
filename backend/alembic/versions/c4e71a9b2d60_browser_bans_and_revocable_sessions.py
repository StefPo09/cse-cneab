"""Add server-side session revocation and browser-scoped login bans.

Revision ID: c4e71a9b2d60
Revises: 9c51d2e7a640
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c4e71a9b2d60"
down_revision: Union[str, Sequence[str], None] = "4b7c9e2a1f60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Old rows contain IP hashes. They must not be interpreted as browser identifiers.
    op.execute(sa.text("DELETE FROM login_attempts"))
    op.alter_column(
        "login_attempts",
        "client_ip_hash",
        new_column_name="browser_id_hash",
        existing_type=sa.String(length=64),
        existing_nullable=False,
    )
    op.create_table(
        "auth_sessions",
        sa.Column("session_id", sa.String(length=64), primary_key=True),
        sa.Column("username", sa.String(length=150), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_auth_sessions_username", "auth_sessions", ["username"])


def downgrade() -> None:
    op.drop_index("ix_auth_sessions_username", table_name="auth_sessions")
    op.drop_table("auth_sessions")
    op.alter_column(
        "login_attempts",
        "browser_id_hash",
        new_column_name="client_ip_hash",
        existing_type=sa.String(length=64),
        existing_nullable=False,
    )
