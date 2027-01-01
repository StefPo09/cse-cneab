import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
import pytest

from app.core.config import settings


def test_all_migrations_apply_cleanly_to_a_new_database(
    tmp_path: Path,
    monkeypatch,
) -> None:
    database = tmp_path / "migrations.sqlite3"
    monkeypatch.setattr(
        settings,
        "database_url",
        f"sqlite+aiosqlite:///{database.as_posix()}",
    )
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_config = Config(str(backend_dir / "alembic.ini"))

    command.upgrade(alembic_config, "head")
    command.check(alembic_config)
    expected_revision = ScriptDirectory.from_config(
        alembic_config
    ).get_current_head()

    with sqlite3.connect(database) as connection:
        revision = connection.execute(
            "SELECT version_num FROM alembic_version"
        ).fetchone()[0]
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
        description = connection.execute(
            "SELECT description FROM team_presentation WHERE id = 1"
        ).fetchone()[0]

    assert revision == expected_revision
    assert {
        "feedback",
        "feedback_rate_limits",
        "feedback_daily_limits",
        "known_browsers",
        "login_attempts",
        "login_ip_delays",
        "notifications",
        "users",
    }.issubset(tables)
    assert "CȘE CNEAB" in description
    assert "Biroul executiv (BEx)" in description


def test_post_type_migration_preserves_existing_articles(
    tmp_path: Path,
    monkeypatch,
) -> None:
    database = tmp_path / "existing_posts.sqlite3"
    monkeypatch.setattr(
        settings,
        "database_url",
        f"sqlite+aiosqlite:///{database.as_posix()}",
    )
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_config = Config(str(backend_dir / "alembic.ini"))

    command.upgrade(alembic_config, "46a1c8d7e209")
    with sqlite3.connect(database) as connection:
        connection.execute(
            """
            INSERT INTO posts (title, slug, excerpt, content, status)
            VALUES (?, ?, ?, ?, ?)
            """,
            ("Existing news", "existing-news", "Saved excerpt", "Saved content", "published"),
        )

    command.upgrade(alembic_config, "head")
    with sqlite3.connect(database) as connection:
        existing_post = connection.execute(
            "SELECT title, post_type, excerpt, content FROM posts WHERE slug = ?",
            ("existing-news",),
        ).fetchone()

    assert existing_post == ("Existing news", "news", "Saved excerpt", "Saved content")


def test_bex_name_migration_updates_seeded_members(
    tmp_path: Path,
    monkeypatch,
) -> None:
    database = tmp_path / "bex_names.sqlite3"
    monkeypatch.setattr(
        settings,
        "database_url",
        f"sqlite+aiosqlite:///{database.as_posix()}",
    )
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_config = Config(str(backend_dir / "alembic.ini"))

    command.upgrade(alembic_config, "7d3a6c1b9e42")
    with sqlite3.connect(database) as connection:
        seeded_names = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM team_members ORDER BY display_order"
            )
        }

    assert seeded_names == {
        "Munteanu Iustinian",
        "Ster Briana",
        "Hardalau Darius",
        "Udrea Matei",
        "Briciu Alessia",
    }

    command.upgrade(alembic_config, "head")
    with sqlite3.connect(database) as connection:
        updated_names = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM team_members ORDER BY display_order"
            )
        }

    assert updated_names == {
        "Munteanu Iustinian",
        "Ster Briana-Alexandra",
        "Hărdălău Mihai-Darius",
        "Udrea Matei",
        "Briciu Alessia-Gabriela",
    }


@pytest.mark.parametrize("role", ["vice_president", "user"])
def test_contact_messages_go_to_the_chosen_vice_president_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, role: str
) -> None:
    database = tmp_path / "contact.sqlite3"
    monkeypatch.setattr(settings, "database_url", f"sqlite+aiosqlite:///{database.as_posix()}")
    alembic_config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    command.upgrade(alembic_config, "c5a1e9d3f7b2")
    with sqlite3.connect(database) as connection:
        for username, name in (("matei", "Udrea Matei"), ("briana", "Ster Briana-Alexandra")):
            connection.execute(
                "INSERT INTO users (id, username, username_key, password_hash, first_name,"
                " last_name, role, member_id, is_active, must_change_password)"
                " VALUES (?, ?, ?, 'x', 'A', 'B', ?,"
                " (SELECT id FROM team_members WHERE name = ?), 1, 0)",
                # ID 1 has to be an administrator.
                (2 if username == "matei" else 3, username, username, role, name),
            )

    command.upgrade(alembic_config, "head")
    with sqlite3.connect(database) as connection:
        chosen = connection.execute("SELECT username FROM users WHERE receives_contact").fetchall()
        assert connection.execute("SELECT COUNT(*) FROM user_roles").fetchone() == (2,)
    assert chosen == ([("matei",)] if role == "vice_president" else [])

    command.downgrade(alembic_config, "c5a1e9d3f7b2")
    command.upgrade(alembic_config, "head")
