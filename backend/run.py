import asyncio
import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
import uvicorn

from app.core.accounts import count_active_admins
from app.core.config import settings
from app.core.db import SessionLocal, engine


async def _has_active_admin() -> bool:
    try:
        async with SessionLocal() as db:
            return await count_active_admins(db) > 0
    finally:
        await engine.dispose()


def main() -> None:
    backend_dir = Path(__file__).resolve().parent
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    command.upgrade(alembic_config, "head")
    if not asyncio.run(_has_active_admin()):
        logging.getLogger("app.startup").warning(
            "No active administrator. Run: python -m app.core.users import-env (or create-admin)."
        )
    uvicorn.run(
        "app.main:app",
        host=settings.backend_host,
        port=settings.backend_port,
        reload=settings.environment.casefold() != "production",
        # The application logs each request itself, without addresses or queries.
        access_log=settings.environment.casefold() != "production",
    )


if __name__ == "__main__":
    main()
