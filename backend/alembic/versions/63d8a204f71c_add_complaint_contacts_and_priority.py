"""Add complaint contact data and notification priority.

Revision ID: 63d8a204f71c
Revises: 9c51d2e7a640
Create Date: 2026-12-26
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "63d8a204f71c"
down_revision: Union[str, Sequence[str], None] = "9c51d2e7a640"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("feedback", sa.Column("phone", sa.String(length=32), nullable=True))
    op.add_column(
        "notifications",
        sa.Column(
            "priority",
            sa.String(length=20),
            server_default="normal",
            nullable=False,
        ),
    )


def downgrade() -> None:
    with op.batch_alter_table("notifications") as batch_op:
        batch_op.drop_column("priority")
    op.drop_column("feedback", "phone")
