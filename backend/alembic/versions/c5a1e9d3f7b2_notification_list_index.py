"""Index one person's notifications by date.

Revision ID: c5a1e9d3f7b2
Revises: c5f1a8d3e6b9
"""

from alembic import op

revision = "c5a1e9d3f7b2"
down_revision = "c5f1a8d3e6b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_notifications_user_created", "notifications", ["user_id", "created_at"])
    # The new index starts with the same column, so the old one only costs writes.
    op.drop_index("ix_notifications_user_id", table_name="notifications")


def downgrade() -> None:
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.drop_index("ix_notifications_user_created", table_name="notifications")
