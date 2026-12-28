"""event category, audience, registration, contact and schedule changes

Revision ID: e7a3c9d1b5f2
Revises: b4e8d1a6c3f9
Create Date: 2026-12-28
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e7a3c9d1b5f2"
down_revision: Union[str, Sequence[str], None] = "b4e8d1a6c3f9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns() -> list[sa.Column]:
    return [
        sa.Column("category", sa.String(30), nullable=True),
        sa.Column("audience", sa.String(200), nullable=True),
        sa.Column("registration", sa.String(20), server_default="unknown", nullable=False),
        sa.Column("registration_url", sa.String(500), nullable=True),
        sa.Column("registration_deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("registration_note", sa.String(500), nullable=True),
        sa.Column("info_url", sa.String(500), nullable=True),
        sa.Column("organiser_contact", sa.String(200), nullable=True),
        sa.Column("rescheduled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("change_note", sa.String(500), nullable=True),
    ]


def upgrade() -> None:
    for column in _columns():
        op.add_column("events", column)
    # Cancelled events are public from now on. Those cancelled while that still
    # meant "hidden" stay hidden.
    op.execute("UPDATE events SET status = 'archived' WHERE status = 'cancelled'")


def downgrade() -> None:
    with op.batch_alter_table("events") as batch:
        for column in _columns():
            batch.drop_column(column.name)
