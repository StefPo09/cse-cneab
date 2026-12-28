"""Alternative text for cover images and member photos.

Revision ID: a9c3f7e1b5d8
Revises: f8c2a6d9e413
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a9c3f7e1b5d8"
down_revision: Union[str, Sequence[str], None] = "f8c2a6d9e413"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = (
    ("posts", "cover_image_alt"),
    ("events", "cover_image_alt"),
    ("team_members", "photo_alt"),
)


def upgrade() -> None:
    for table, column in COLUMNS:
        op.add_column(table, sa.Column(column, sa.String(length=300), nullable=True))


def downgrade() -> None:
    for table, column in COLUMNS:
        op.drop_column(table, column)
