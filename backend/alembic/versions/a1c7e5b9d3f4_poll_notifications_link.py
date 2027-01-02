"""Point poll notifications at the polls section of the panel

Revision ID: a1c7e5b9d3f4
Revises: d8b4f1a6c3e2
"""

from alembic import op

revision = "a1c7e5b9d3f4"
down_revision = "d8b4f1a6c3e2"
branch_labels = None
depends_on = None

_MOVE = (
    "UPDATE notifications SET href = '{new}' "
    "WHERE title = 'Sondaj nou' AND href = '{old}'"
)


def upgrade() -> None:
    op.execute(_MOVE.format(old="/admin#continut", new="/admin#sondaje"))


def downgrade() -> None:
    op.execute(_MOVE.format(old="/admin#sondaje", new="/admin#continut"))
