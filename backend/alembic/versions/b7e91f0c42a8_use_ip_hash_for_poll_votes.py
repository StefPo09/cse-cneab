"""Use IP hashes to enforce one vote per poll and IP.

Revision ID: b7e91f0c42a8
Revises: 3c84e5a1d2f0
Create Date: 2026-12-25
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7e91f0c42a8"
down_revision: Union[str, Sequence[str], None] = "3c84e5a1d2f0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("poll_votes", recreate="always") as batch_op:
        batch_op.drop_constraint("uq_poll_vote_voter", type_="unique")
        batch_op.alter_column(
            "voter_token_hash",
            new_column_name="voter_ip_hash",
            existing_type=sa.String(length=64),
            existing_nullable=False,
        )


def downgrade() -> None:
    with op.batch_alter_table("poll_votes", recreate="always") as batch_op:
        batch_op.alter_column(
            "voter_ip_hash",
            new_column_name="voter_token_hash",
            existing_type=sa.String(length=64),
            existing_nullable=False,
        )
        batch_op.create_unique_constraint(
            "uq_poll_vote_voter",
            ["poll_id", "voter_token_hash"],
        )
