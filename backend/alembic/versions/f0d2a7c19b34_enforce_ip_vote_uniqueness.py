"""Enforce one poll vote per IP hash.

Revision ID: f0d2a7c19b34
Revises: b7e91f0c42a8
Create Date: 2026-12-25
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f0d2a7c19b34"
down_revision: Union[str, Sequence[str], None] = "b7e91f0c42a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Preserve historical totals; browser hashes cannot be converted to IP hashes.
    op.execute(sa.text("DELETE FROM poll_votes"))
    op.create_index(
        "uq_poll_votes_poll_ip_hash",
        "poll_votes",
        ["poll_id", "voter_ip_hash"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_poll_votes_poll_ip_hash", table_name="poll_votes")
