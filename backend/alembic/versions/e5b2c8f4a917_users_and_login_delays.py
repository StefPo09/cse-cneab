"""Store staff accounts in the database and add per-IP login delays.

Revision ID: e5b2c8f4a917
Revises: c4e71a9b2d60
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5b2c8f4a917"
down_revision: Union[str, Sequence[str], None] = "c4e71a9b2d60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _create_sessions_and_notifications(owner: sa.Column, second_owner: sa.Column) -> None:
    op.create_table(
        "auth_sessions",
        sa.Column("session_id", sa.String(length=64), primary_key=True),
        owner,
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(f"ix_auth_sessions_{owner.name}", "auth_sessions", [owner.name])
    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        second_owner,
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("priority", sa.String(length=20), server_default="normal", nullable=False),
        sa.Column("href", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(f"ix_notifications_{second_owner.name}", "notifications", [second_owner.name])


def _user_column() -> sa.Column:
    return sa.Column(
        "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("username", sa.String(length=150), nullable=False),
        sa.Column("username_key", sa.String(length=150), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("display_name", sa.String(length=150), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column(
            "member_id",
            sa.Integer(),
            sa.ForeignKey("team_members.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("must_change_password", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("username_key"),
        sa.UniqueConstraint("member_id"),
    )

    # Sessions and notifications were keyed by .env usernames. No users exist yet
    # to map them to, so both are recreated empty.
    op.drop_table("auth_sessions")
    op.drop_table("notifications")
    _create_sessions_and_notifications(_user_column(), _user_column())

    with op.batch_alter_table("login_attempts") as batch:
        batch.drop_column("blocked_until")
        batch.add_column(sa.Column("banned_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("browser_label", sa.String(length=100), nullable=True))
        batch.add_column(sa.Column("attempted_user_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            "fk_login_attempts_attempted_user",
            "users",
            ["attempted_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "login_ip_delays",
        sa.Column("ip_hash", sa.String(length=64), primary_key=True),
        sa.Column("failures", sa.Integer(), nullable=False),
        sa.Column("last_failure_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("delayed_until", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_login_ip_delays_last_failure_at", "login_ip_delays", ["last_failure_at"])

    op.create_table(
        "known_browsers",
        sa.Column("browser_id_hash", sa.String(length=64), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_known_browsers_user_id", "known_browsers", ["user_id"])


def downgrade() -> None:
    op.drop_table("known_browsers")
    op.drop_table("login_ip_delays")
    with op.batch_alter_table("login_attempts") as batch:
        batch.drop_constraint("fk_login_attempts_attempted_user", type_="foreignkey")
        batch.drop_column("attempted_user_id")
        batch.drop_column("browser_label")
        batch.drop_column("banned_at")
        batch.add_column(sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=True))
    op.drop_table("auth_sessions")
    op.drop_table("notifications")
    _create_sessions_and_notifications(
        sa.Column("username", sa.String(length=150), nullable=False),
        sa.Column("username", sa.String(length=150), nullable=False),
    )
    op.drop_table("users")
