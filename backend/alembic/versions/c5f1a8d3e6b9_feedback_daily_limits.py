"""Count ideas and complaints per browser and day.

Revision ID: c5f1a8d3e6b9
Revises: 2e86d414fbfe
"""

from alembic import op
import sqlalchemy as sa


revision = "c5f1a8d3e6b9"
down_revision = "2e86d414fbfe"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "feedback_daily_limits",
        sa.Column("browser_hash", sa.String(length=64), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("submissions", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("browser_hash"),
    )
    op.create_index(
        "ix_feedback_daily_limits_day", "feedback_daily_limits", ["day"]
    )


def downgrade() -> None:
    op.drop_index("ix_feedback_daily_limits_day", table_name="feedback_daily_limits")
    op.drop_table("feedback_daily_limits")
