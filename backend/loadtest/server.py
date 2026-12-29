"""The throwaway API process. Started by the runner, never by hand or in production."""

import asyncio
import os
from pathlib import Path
import sys

BACKEND = Path(__file__).resolve().parent.parent


def require_disposable(environment: dict[str, str]) -> Path:
    """Refuse to migrate or seed anything that is not inside the run's own folder."""
    directory = environment.get("LOADTEST_DIR", "")
    url = environment.get("DATABASE_URL", "")
    prefix = "sqlite+aiosqlite:///"
    if environment.get("ENVIRONMENT") != "test" or not directory or not url.startswith(prefix):
        raise SystemExit("The load-test server is only started by `python -m loadtest`.")
    database = Path(url.removeprefix(prefix)).resolve()
    if database.parent != Path(directory).resolve() or database.exists():
        raise SystemExit("The load-test database must be a new file in the run's own folder.")
    return database


def main() -> None:
    require_disposable(dict(os.environ))

    from alembic import command
    from alembic.config import Config
    import uvicorn

    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    command.upgrade(config, "head")

    from app.core import email_queue
    from app.core.db import engine
    from app.main import app
    from loadtest.instrumentation import DatabaseStats, process_stats
    from loadtest.seed import seed

    async def prepare() -> dict:
        try:
            return await seed()
        finally:
            await engine.dispose()

    manifest = asyncio.run(prepare())
    email_queue.INTERVAL_SECONDS = float(os.environ.get("LOADTEST_EMAIL_INTERVAL", "1"))
    database = DatabaseStats()
    database.attach(engine.sync_engine)

    server = uvicorn.Server(uvicorn.Config(
        app,
        host="127.0.0.1",
        port=int(os.environ["LOADTEST_PORT"]),
        proxy_headers=True,
        forwarded_allow_ips="127.0.0.1",
    ))

    # These routes exist only in this process; the application has none of them.
    @app.get("/__loadtest__/manifest")
    async def get_manifest() -> dict:
        return manifest

    @app.get("/__loadtest__/stats")
    async def get_stats() -> dict:
        return process_stats(database)

    @app.post("/__loadtest__/shutdown")
    async def shutdown() -> None:
        server.should_exit = True

    server.run()
    sys.exit(0)


if __name__ == "__main__":
    main()
