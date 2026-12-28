"""Removing the second factor of someone who lost it. Nothing is ever revealed."""

from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security_events, two_factor
from app.core.accounts import end_user_access
from app.models.security import AccountRecoveryRequest
from app.models.user import User

# A request for an administrator's account waits this long for a second one.
REQUEST_LIFETIME = timedelta(hours=24)
# A demoted administrator is still protected like one for this long.
FORMER_ADMIN_PERIOD = timedelta(days=30)


async def reset_two_factor(
    db: AsyncSession,
    user: User,
    now: datetime,
    record: AccountRecoveryRequest,
    approved_by: int | None = None,
) -> None:
    """Add the reset to the caller's transaction and close its record."""
    await two_factor.remove_all(db, user.id)
    await end_user_access(db, user.id)
    record.status, record.approved_by, record.resolved_at = "completed", approved_by, now
    await security_events.record(
        db, user.id, "admin_recovery", now, actor_id=approved_by or record.requested_by
    )
    security_events.notify_owner(
        db, user, "Autentificarea în doi pași a fost resetată",
        "Un administrator a dezactivat autentificarea în doi pași și a închis sesiunile contului tău. "
        "După autentificare o poți activa din nou. Dacă nu ai cerut acest lucru, anunță echipa.",
        now,
    )
