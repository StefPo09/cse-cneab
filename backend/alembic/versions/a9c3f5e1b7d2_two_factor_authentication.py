"""Two-factor authentication, the account security log and session details.

Revision ID: a9c3f5e1b7d2
Revises: f8c2a6d9e413
Create Date: 2026-12-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a9c3f5e1b7d2"
down_revision: Union[str, Sequence[str], None] = "f8c2a6d9e413"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _user(name: str = "user_id", *, ondelete: str = "CASCADE", **options) -> sa.Column:
    return sa.Column(name, sa.Integer(), sa.ForeignKey("users.id", ondelete=ondelete), **options)


def _time(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def upgrade() -> None:
    op.add_column("auth_sessions", sa.Column("browser_label", sa.String(length=80), nullable=True))
    op.add_column("auth_sessions", sa.Column("auth_method", sa.String(length=20), nullable=True))
    op.add_column("auth_sessions", _time("reauthenticated_at", True))

    op.create_table(
        "two_factor_settings",
        _user(primary_key=True),
        sa.Column("email_address", sa.String(length=255), nullable=True),
        _time("email_enabled_at", True),
        _time("email_last_used_at", True),
        sa.Column("preferred_method", sa.String(length=10), nullable=True),
        sa.Column("failed_attempts", sa.Integer(), nullable=False),
        _time("window_started_at", True),
        _time("locked_until", True),
        _time("created_at"),
        _time("updated_at"),
    )
    op.create_table(
        "totp_credentials",
        sa.Column("id", sa.Integer(), primary_key=True),
        _user(nullable=False),
        sa.Column("label", sa.String(length=60), nullable=False),
        sa.Column("secret_encrypted", sa.String(length=255), nullable=False),
        _time("created_at"),
        _time("confirmed_at", True),
        _time("last_used_at", True),
        sa.Column("last_step", sa.Integer(), nullable=True),
    )
    op.create_index("ix_totp_credentials_user_id", "totp_credentials", ["user_id"])
    op.create_table(
        "recovery_codes",
        sa.Column("code_hash", sa.String(length=64), primary_key=True),
        _user(nullable=False),
        _time("created_at"),
        _time("used_at", True),
    )
    op.create_index("ix_recovery_codes_user_id", "recovery_codes", ["user_id"])
    op.create_table(
        "two_factor_challenges",
        sa.Column("token_hash", sa.String(length=64), primary_key=True),
        _user(nullable=False),
        sa.Column("purpose", sa.String(length=12), nullable=False),
        sa.Column("bound_to", sa.String(length=64), nullable=False),
        _time("created_at"),
        _time("expires_at"),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("email_code_hash", sa.String(length=64), nullable=True),
        _time("email_code_expires_at", True),
    )
    op.create_index("ix_two_factor_challenges_user_id", "two_factor_challenges", ["user_id"])
    op.create_table(
        "two_factor_email_sends",
        sa.Column("id", sa.Integer(), primary_key=True),
        _user(nullable=False),
        sa.Column("browser_hash", sa.String(length=64), nullable=False),
        sa.Column("ip_hash", sa.String(length=64), nullable=False),
        _time("sent_at"),
    )
    op.create_index("ix_two_factor_email_sends_user_id", "two_factor_email_sends", ["user_id"])
    op.create_index("ix_two_factor_email_sends_sent_at", "two_factor_email_sends", ["sent_at"])
    op.create_table(
        "security_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        _user(nullable=False),
        _user("actor_id", ondelete="SET NULL", nullable=True),
        sa.Column("event", sa.String(length=40), nullable=False),
        sa.Column("outcome", sa.String(length=10), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=True),
        sa.Column("browser_label", sa.String(length=80), nullable=True),
        _time("created_at"),
    )
    op.create_index("ix_security_events_user_time", "security_events", ["user_id", "created_at"])
    op.create_index("ix_security_events_created_at", "security_events", ["created_at"])
    op.create_table(
        "account_recovery_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        _user(nullable=False),
        _user("requested_by", ondelete="SET NULL", nullable=True),
        _user("approved_by", ondelete="SET NULL", nullable=True),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("status", sa.String(length=10), nullable=False),
        _time("created_at"),
        _time("resolved_at", True),
    )
    op.create_index("ix_account_recovery_requests_user_id", "account_recovery_requests", ["user_id"])


def downgrade() -> None:
    for table in (
        "account_recovery_requests", "security_events", "two_factor_email_sends",
        "two_factor_challenges", "recovery_codes", "totp_credentials", "two_factor_settings",
    ):
        op.drop_table(table)
    for column in ("reauthenticated_at", "auth_method", "browser_label"):
        op.drop_column("auth_sessions", column)
