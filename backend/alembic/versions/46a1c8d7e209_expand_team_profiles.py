"""Add extended public team profile fields.

Revision ID: 46a1c8d7e209
Revises: 28b5d9e42f61
Create Date: 2026-12-26
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "46a1c8d7e209"
down_revision: Union[str, Sequence[str], None] = "28b5d9e42f61"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("team_members", sa.Column("responsibilities", sa.JSON(), nullable=True))
    op.add_column("team_members", sa.Column("projects", sa.JSON(), nullable=True))
    op.add_column("team_members", sa.Column("achievements", sa.JSON(), nullable=True))
    op.add_column("team_members", sa.Column("contact_email", sa.String(length=255), nullable=True))
    op.add_column("team_members", sa.Column("contact_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("team_members", "contact_url")
    op.drop_column("team_members", "contact_email")
    op.drop_column("team_members", "achievements")
    op.drop_column("team_members", "projects")
    op.drop_column("team_members", "responsibilities")
