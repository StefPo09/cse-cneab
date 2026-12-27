"""Synchronize seeded executive-board names with the current BEx roster.

Revision ID: d2e6a9c41b73
Revises: a83f20d19b6e
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d2e6a9c41b73"
down_revision: Union[str, Sequence[str], None] = "a83f20d19b6e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


NAME_UPDATES = (
    ("Ster Briana", "Ster Briana-Alexandra"),
    ("Hardalau Darius", "Hărdălău Mihai-Darius"),
    ("Briciu Alessia", "Briciu Alessia-Gabriela"),
)


def upgrade() -> None:
    connection = op.get_bind()
    for old_name, new_name in NAME_UPDATES:
        connection.execute(
            sa.text("UPDATE team_members SET name = :new_name WHERE name = :old_name"),
            {"old_name": old_name, "new_name": new_name},
        )


def downgrade() -> None:
    connection = op.get_bind()
    for old_name, new_name in NAME_UPDATES:
        connection.execute(
            sa.text("UPDATE team_members SET name = :old_name WHERE name = :new_name"),
            {"old_name": old_name, "new_name": new_name},
        )
