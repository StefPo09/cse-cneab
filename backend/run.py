from pathlib import Path

from alembic import command
from alembic.config import Config
import uvicorn


if __name__ == "__main__":
    backend_dir = Path(__file__).resolve().parent
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    command.upgrade(alembic_config, "head")
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)
