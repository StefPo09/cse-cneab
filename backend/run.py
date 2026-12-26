from pathlib import Path

from alembic import command
from alembic.config import Config
import uvicorn

from app.core.config import settings


def main() -> None:
    backend_dir = Path(__file__).resolve().parent
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    command.upgrade(alembic_config, "head")
    uvicorn.run(
        "app.main:app",
        host=settings.backend_host,
        port=settings.backend_port,
        reload=settings.environment.casefold() != "production",
    )


if __name__ == "__main__":
    main()
