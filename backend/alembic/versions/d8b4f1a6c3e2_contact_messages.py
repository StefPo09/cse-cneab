"""Contact form messages and who is told about them.

Revision ID: d8b4f1a6c3e2
Revises: c5a1e9d3f7b2
Create Date: 2027-01-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8b4f1a6c3e2"
down_revision: Union[str, Sequence[str], None] = "c5a1e9d3f7b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "contact_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("subject", sa.String(length=150), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    with op.batch_alter_table("email_deliveries") as batch:
        batch.alter_column("notification_id", existing_type=sa.Integer(), nullable=True)
        batch.add_column(sa.Column("contact_message_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            "fk_email_deliveries_contact_message",
            "contact_messages",
            ["contact_message_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch.create_unique_constraint(
            "uq_email_deliveries_contact_message", ["contact_message_id"]
        )
        batch.create_check_constraint(
            "ck_email_deliveries_source",
            "(notification_id IS NULL) <> (contact_message_id IS NULL)",
        )
    # Added in place: rebuilding `users` would drop its view and generated column.
    op.add_column(
        "users",
        sa.Column("receives_contact", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    # The vice-president the council chose; the administrator can move it later.
    op.execute(
        "UPDATE users SET receives_contact = 1 WHERE role = 'vice_president' AND member_id IN "
        "(SELECT id FROM team_members WHERE name = 'Udrea Matei')"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE users DROP COLUMN receives_contact")
    op.execute("DELETE FROM email_deliveries WHERE notification_id IS NULL")
    with op.batch_alter_table("email_deliveries") as batch:
        batch.drop_constraint("ck_email_deliveries_source", type_="check")
        batch.drop_constraint("uq_email_deliveries_contact_message", type_="unique")
        batch.drop_constraint("fk_email_deliveries_contact_message", type_="foreignkey")
        batch.drop_column("contact_message_id")
        batch.alter_column("notification_id", existing_type=sa.Integer(), nullable=False)
    op.drop_table("contact_messages")
