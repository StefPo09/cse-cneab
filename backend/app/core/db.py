from collections.abc import AsyncGenerator

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings
from app.core.search import SQL_FUNCTION, normalize_search_text


class Base(DeclarativeBase):
    pass


engine = create_async_engine(settings.database_url, echo=settings.environment == "development")
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


# Only the application engine gets these. Alembic builds its own engine and must
# keep foreign keys off: rebuilding a table would otherwise cascade deletes.
@event.listens_for(engine.sync_engine, "connect")
def _configure_sqlite(dbapi_connection, _record) -> None:
    dbapi_connection.create_function(SQL_FUNCTION, 1, normalize_search_text, deterministic=True)
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA foreign_keys=ON")
    finally:
        cursor.close()


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with SessionLocal() as session:
        yield session
