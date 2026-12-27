import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config

from app.core.config import settings


def test_bex_display_order_migration(
    tmp_path: Path,
    monkeypatch,
) -> None:
    database = tmp_path / "bex_display_order.sqlite3"
    monkeypatch.setattr(
        settings,
        "database_url",
        f"sqlite+aiosqlite:///{database.as_posix()}",
    )
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_config = Config(str(backend_dir / "alembic.ini"))

    command.upgrade(alembic_config, "d2e6a9c41b73")
    command.upgrade(alembic_config, "head")

    with sqlite3.connect(database) as connection:
        ordered_names = [
            row[0]
            for row in connection.execute(
                "SELECT name FROM team_members ORDER BY display_order, name"
            )
        ]

    assert ordered_names == [
        "Munteanu Iustinian",
        "Ster Briana-Alexandra",
        "Hărdălău Mihai-Darius",
        "Udrea Matei",
        "Briciu Alessia-Gabriela",
    ]
