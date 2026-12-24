"""Seed the initial CSE CNEAB executive board.

Revision ID: 7d3a6c1b9e42
Revises: 152f51cf259e
Create Date: 2026-12-24
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "7d3a6c1b9e42"
down_revision: Union[str, Sequence[str], None] = "152f51cf259e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


MEMBERS = (
    ("Munteanu Iustinian", "Președinte", 0),
    ("Ster Briana", "Vicepreședinte", 1),
    ("Hardalau Darius", "Vicepreședinte", 2),
    ("Udrea Matei", "Vicepreședinte", 3),
    ("Briciu Alessia", "Secretar Executiv", 4),
)


def upgrade() -> None:
    team_members = sa.table(
        "team_members",
        sa.column("name", sa.String),
        sa.column("position", sa.String),
        sa.column("photo_url", sa.String),
        sa.column("display_order", sa.Integer),
        sa.column("is_active", sa.Boolean),
    )
    connection = op.get_bind()
    existing_names = set(connection.execute(sa.select(team_members.c.name)).scalars())

    for name, position, display_order in MEMBERS:
        if name not in existing_names:
            connection.execute(
                team_members.insert().values(
                    name=name,
                    position=position,
                    photo_url=None,
                    display_order=display_order,
                    is_active=True,
                )
            )


def downgrade() -> None:
    team_members = sa.table(
        "team_members",
        sa.column("name", sa.String),
        sa.column("position", sa.String),
        sa.column("photo_url", sa.String),
    )
    op.execute(
        team_members.delete().where(
            sa.tuple_(team_members.c.name, team_members.c.position).in_(
                [(name, position) for name, position, _ in MEMBERS]
            ),
            team_members.c.photo_url.is_(None),
        )
    )
