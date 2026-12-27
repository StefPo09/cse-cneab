"""Set the public BEx display order.

Revision ID: 4b7c9e2a1f60
Revises: d2e6a9c41b73
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "4b7c9e2a1f60"
down_revision: Union[str, Sequence[str], None] = "d2e6a9c41b73"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


BEX_DISPLAY_ORDER = (
    "Munteanu Iustinian",
    "Ster Briana-Alexandra",
    "Hărdălău Mihai-Darius",
    "Udrea Matei",
    "Briciu Alessia-Gabriela",
)


def upgrade() -> None:
    connection = op.get_bind()
    for display_order, name in enumerate(BEX_DISPLAY_ORDER, start=1):
        connection.execute(
            sa.text(
                "UPDATE team_members SET display_order = :display_order "
                "WHERE name = :name"
            ),
            {"display_order": display_order, "name": name},
        )


def downgrade() -> None:
    # The previous display_order values are not stored elsewhere, so this
    # presentation-only migration intentionally leaves the current order.
    pass
