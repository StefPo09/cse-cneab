"""Notification details and the outgoing e-mail queue.

Revision ID: c7e2b9a4d1f8
Revises: a1d4f7c2b9e3
Create Date: 2026-12-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7e2b9a4d1f8"
down_revision: Union[str, Sequence[str], None] = "a1d4f7c2b9e3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("notifications") as batch:
        batch.add_column(sa.Column("kind", sa.String(length=10), server_default="new", nullable=False))
        batch.add_column(sa.Column("details", sa.Text(), nullable=True))
        batch.add_column(sa.Column("feedback_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            "fk_notifications_feedback", "feedback", ["feedback_id"], ["id"], ondelete="CASCADE"
        )
        batch.create_index("ix_notifications_feedback_id", ["feedback_id"])
    op.execute("UPDATE notifications SET kind = 'important' WHERE priority = 'important'")

    op.create_table(
        "email_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "notification_id",
            sa.Integer(),
            sa.ForeignKey("notifications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=10), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_error", sa.String(length=200), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("notification_id"),
    )
    op.create_index("ix_email_deliveries_due", "email_deliveries", ["status", "next_attempt_at"])


def downgrade() -> None:
    op.drop_table("email_deliveries")
    with op.batch_alter_table("notifications") as batch:
        batch.drop_index("ix_notifications_feedback_id")
        batch.drop_constraint("fk_notifications_feedback", type_="foreignkey")
        batch.drop_column("feedback_id")
        batch.drop_column("details")
        batch.drop_column("kind")
