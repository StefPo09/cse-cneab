"""Add staff notifications and editable BEx presentation.

Revision ID: ab18fe019f22
Revises: 7d3a6c1b9e42
Create Date: 2026-12-24
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "ab18fe019f22"
down_revision: Union[str, Sequence[str], None] = "7d3a6c1b9e42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("username", sa.String(length=150), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("href", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_notifications_username", "notifications", ["username"], unique=False
    )

    op.create_table(
        "team_presentation",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.bulk_insert(
        sa.table(
            "team_presentation",
            sa.column("id", sa.Integer),
            sa.column("title", sa.String),
            sa.column("description", sa.Text),
        ),
        [
            {
                "id": 1,
                "title": "Reprezentare, coordonare și inițiativă.",
                "description": (
                    "Biroul Executiv (BEx) este echipa care coordonează activitatea "
                    "Consiliului Școlar al Elevilor și susține reprezentarea elevilor "
                    "în comunitatea Colegiului. Membrii și funcțiile afișate mai jos "
                    "sunt cele publicate de CSE CNEAB."
                ),
            }
        ],
    )


def downgrade() -> None:
    op.drop_table("team_presentation")
    op.drop_index("ix_notifications_username", table_name="notifications")
    op.drop_table("notifications")
