"""Add the roles table, first and last names and the permanent user_N name.

Revision ID: a1d4f7c2b9e3
Revises: e5b2c8f4a917
Create Date: 2026-12-28

A later migration that rebuilds `users` must drop the `user_roles` view first,
recreate it afterwards and keep the generated column and the check on ID 1.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1d4f7c2b9e3"
down_revision: Union[str, Sequence[str], None] = "e5b2c8f4a917"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


ROLES = (
    ("admin", "Administrator", None),
    ("president", "Președinte", 1),
    ("vice_president", "Vicepreședinte", 3),
    ("secretary", "Secretar Executiv", 1),
    ("user", "Utilizator", None),
)
SHARED_COLUMNS = (
    "id, username, username_key, password_hash, email, role, member_id,"
    " is_active, must_change_password, created_at, updated_at"
)


def _create_users(*own: sa.schema.SchemaItem) -> None:
    """Create `users_new` with the columns both schema versions share."""
    op.create_table(
        "users_new",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("username", sa.String(length=150), nullable=False),
        sa.Column("username_key", sa.String(length=150), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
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
        *own,
    )


def _replace_users() -> None:
    # Foreign keys are off in Alembic, so dropping the old table cascades nothing.
    op.drop_table("users")
    op.rename_table("users_new", "users")


def upgrade() -> None:
    connection = op.get_bind()
    accounts = connection.execute(
        sa.text(
            "SELECT users.id, users.role, users.is_active, users.display_name, team_members.name"
            " FROM users LEFT JOIN team_members ON team_members.id = users.member_id"
        )
    ).fetchall()
    # Checked before anything changes, so a refused migration leaves no trace.
    if accounts and not any(
        row.id == 1 and row.role == "admin" and row.is_active for row in accounts
    ):
        raise RuntimeError(
            "Contul cu ID 1 trebuie să fie un administrator activ. "
            "Corectează conturile și rulează din nou migrarea."
        )

    roles = op.create_table(
        "roles",
        sa.Column("code", sa.String(length=20), primary_key=True),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("max_active", sa.Integer(), nullable=True),
    )
    op.bulk_insert(
        roles, [{"code": code, "name": name, "max_active": limit} for code, name, limit in ROLES]
    )

    _create_users(
        sa.Column("code", sa.String(length=20), sa.Computed("'user_' || id", persisted=False)),
        sa.Column("first_name", sa.String(length=150), nullable=False),
        sa.Column("last_name", sa.String(length=150), nullable=False),
        sa.ForeignKeyConstraint(["role"], ["roles.code"]),
        sa.CheckConstraint(
            "id <> 1 OR (role = 'admin' AND is_active = 1)", name="ck_users_first_admin"
        ),
    )
    op.execute(
        f"INSERT INTO users_new ({SHARED_COLUMNS}, first_name, last_name)"
        f" SELECT {SHARED_COLUMNS}, display_name, '' FROM users"
    )
    # Team profile names are written "last name, then first names".
    for row in accounts:
        last, _, first = (row.name or row.display_name).strip().partition(" ")
        if not first:
            first, last = last, ""
        connection.execute(
            sa.text("UPDATE users_new SET first_name = :first, last_name = :last WHERE id = :id"),
            {"first": first.strip(), "last": last, "id": row.id},
        )
    _replace_users()

    op.execute(
        "CREATE VIEW user_roles AS"
        " SELECT users.code, users.username, users.first_name, users.last_name,"
        " users.role, roles.name AS role_name, users.is_active"
        " FROM users JOIN roles ON roles.code = users.role"
        " ORDER BY users.id"
    )


def downgrade() -> None:
    op.execute("DROP VIEW user_roles")
    # The previous code has no 'user' role and would treat such accounts as staff.
    op.execute("UPDATE users SET is_active = 0 WHERE role = 'user'")
    _create_users(sa.Column("display_name", sa.String(length=150), nullable=False))
    op.execute(
        f"INSERT INTO users_new ({SHARED_COLUMNS}, display_name)"
        f" SELECT {SHARED_COLUMNS}, trim(first_name || ' ' || last_name) FROM users"
    )
    _replace_users()
    op.drop_table("roles")
