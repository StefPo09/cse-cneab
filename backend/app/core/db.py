from collections.abc import AsyncGenerator

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings
from app.core.db_monitoring import instrument
from app.core.search_text import contains, rank


class Base(DeclarativeBase):
    pass


# How long a writer waits for another one before giving up.
BUSY_TIMEOUT_MS = 5000
# A WAL file that grew larger is cut back after its next checkpoint.
WAL_SIZE_LIMIT = 64 * 1024 * 1024

# Parameters stay out of logs and error messages: they hold personal data.
engine = create_async_engine(
    settings.database_url,
    echo=settings.environment == "development",
    hide_parameters=True,
)
instrument(engine.sync_engine)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


# Only the application engine gets these. Alembic builds its own engine and must
# keep foreign keys off: rebuilding a table would otherwise cascade deletes.
@event.listens_for(engine.sync_engine, "connect")
def _configure_sqlite(dbapi_connection, _record) -> None:
    dbapi_connection.create_function("search_contains", 2, contains, deterministic=True)
    dbapi_connection.create_function("search_rank", 3, rank, deterministic=True)
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute(f"PRAGMA busy_timeout={BUSY_TIMEOUT_MS}")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute(f"PRAGMA journal_size_limit={WAL_SIZE_LIMIT}")
        cursor.execute("PRAGMA foreign_keys=ON")
    finally:
        cursor.close()


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with SessionLocal() as session:
        yield session
