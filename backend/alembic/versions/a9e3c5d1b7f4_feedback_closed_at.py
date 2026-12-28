"""Record when an idea or complaint was closed.

Revision ID: a9e3c5d1b7f4
Revises: f8c2a6d9e413
Create Date: 2026-12-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a9e3c5d1b7f4"
down_revision: Union[str, Sequence[str], None] = "f8c2a6d9e413"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("feedback", sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_feedback_closed_at", "feedback", ["closed_at"])
    # The real closing date was never stored, so the year starts now.
    op.execute(
        "UPDATE feedback SET closed_at = CURRENT_TIMESTAMP "
        "WHERE status IN ('resolved', 'archived', 'rejected')"
    )


def downgrade() -> None:
    op.drop_index("ix_feedback_closed_at", table_name="feedback")
    op.drop_column("feedback", "closed_at")
