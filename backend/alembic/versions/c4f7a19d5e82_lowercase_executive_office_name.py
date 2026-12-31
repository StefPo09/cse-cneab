"""Write „Biroul executiv” with a lowercase second word in the team presentation.

Revision ID: c4f7a19d5e82
Revises: 2e86d414fbfe
Create Date: 2026-12-31
"""
from typing import Sequence, Union

from alembic import op


revision: str = "c4f7a19d5e82"
down_revision: Union[str, Sequence[str], None] = "2e86d414fbfe"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # REPLACE is case-sensitive; the rest of an edited text stays as it is.
    for column in ("title", "description"):
        op.execute(
            f"UPDATE team_presentation SET {column} = REPLACE(REPLACE({column}, "
            "'Biroul Executiv', 'Biroul executiv'), "
            "'Biroului Executiv', 'Biroului executiv')"
        )


def downgrade() -> None:
    # The old capitals cannot be told apart from text typed this way later.
    pass
