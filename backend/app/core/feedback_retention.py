"""Deletes ideas and complaints a year after they were closed.

The period is stated on /confidentialitate; change both together.
"""

import asyncio
from datetime import datetime, timezone
import logging

from sqlalchemy import delete

from app.core.db import SessionLocal
from app.core.observability import job_context
from app.models.feedback import CLOSED_STATUSES, RETENTION, Feedback

logger = logging.getLogger(__name__)

INTERVAL_SECONDS = 60 * 60


async def purge_expired_feedback(now: datetime | None = None) -> int:
    """Delete what is past its retention and return how many messages that was.

    Notifications and queued e-mails go with them, through the foreign keys.
    Open messages are never deleted.
    """
    now = now or datetime.now(timezone.utc)
    async with SessionLocal() as db:
        result = await db.execute(
            delete(Feedback).where(
                Feedback.status.in_(CLOSED_STATUSES),
                Feedback.closed_at <= now - RETENTION,
            )
        )
        await db.commit()
    if result.rowcount:
        logger.info("Deleted %d expired ideas or complaints.", result.rowcount)
    return result.rowcount


async def run_retention_worker() -> None:
    while True:
        with job_context("retention"):
            try:
                await purge_expired_feedback()
            except Exception:
                logger.exception("Expired ideas and complaints could not be deleted.")
        await asyncio.sleep(INTERVAL_SECONDS)
