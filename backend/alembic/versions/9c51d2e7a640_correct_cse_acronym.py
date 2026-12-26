"""Correct the displayed CȘE acronym in the BEx presentation.

Revision ID: 9c51d2e7a640
Revises: f0d2a7c19b34
Create Date: 2026-12-26
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9c51d2e7a640"
down_revision: Union[str, Sequence[str], None] = "f0d2a7c19b34"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        sa.text(
            "UPDATE team_presentation "
            "SET description = replace(description, 'CSE', 'CȘE') "
            "WHERE description LIKE '%CSE%'"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            "UPDATE team_presentation "
            "SET description = replace(description, 'CȘE', 'CSE') "
            "WHERE description LIKE '%CȘE%'"
        )
    )
