"""Reads the database after the server has stopped and compares it with the run."""

from contextlib import closing
from pathlib import Path
import sqlite3

from loadtest.seed_counts import COUNTS

# `app.core.message_limits.MAX_PUBLIC_EMAILS_PER_HOUR`: this process has no
# settings, so it cannot import the app (test_message_email_cap.py compares them).
MAX_PUBLIC_EMAILS_PER_HOUR = 30


def pending_emails(database: Path) -> int:
    with closing(sqlite3.connect(database)) as connection:
        return connection.execute(
            "SELECT COUNT(*) FROM email_deliveries WHERE status = 'pending'"
        ).fetchone()[0]


def verify(
    database: Path, accepted: dict[str, int], sent_messages: int, *, drained: bool = True
) -> list[str]:
    """`drained` is False when the queue was not given time to empty."""
    problems: list[str] = []
    with closing(sqlite3.connect(database)) as connection:
        def one(statement: str) -> int:
            return connection.execute(statement).fetchone()[0]

        if connection.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            problems.append("SQLite integrity_check failed.")
        if connection.execute("PRAGMA foreign_key_check").fetchall():
            problems.append("A foreign key points to a missing row.")

        miscounted = one(
            "SELECT COUNT(*) FROM poll_options o WHERE o.vote_count !="
            " (SELECT COUNT(*) FROM poll_votes v WHERE v.option_id = o.id)"
        )
        if miscounted:
            problems.append(f"{miscounted} options have a count that differs from their votes.")
        if one(
            "SELECT COUNT(*) FROM (SELECT 1 FROM poll_votes"
            " GROUP BY poll_id, voter_ip_hash HAVING COUNT(*) > 1)"
        ):
            problems.append("An address voted twice.")

        added = {
            "votes": one("SELECT COUNT(*) FROM poll_votes"),
            "feedback": one("SELECT COUNT(*) FROM feedback") - COUNTS["feedback"],
            "posts": one("SELECT COUNT(*) FROM posts") - COUNTS["posts"],
        }
        for name, count in added.items():
            if count != accepted[name]:
                problems.append(f"{name}: {accepted[name]} accepted, but {count} stored.")

        if one(
            "SELECT COUNT(*) FROM (SELECT 1 FROM posts WHERE is_pinned AND status = 'published'"
            " GROUP BY post_type HAVING COUNT(*) > 2)"
        ):
            problems.append("A section has more than two pinned posts.")

        if one(
            "SELECT COUNT(*) FROM feedback_rate_limits WHERE client_ip_hash LIKE 'site:%'"
            f" AND submission_count > {MAX_PUBLIC_EMAILS_PER_HOUR}"
        ):
            problems.append("Public messages caused more e-mail than the hourly cap.")

        unsent = one(
            "SELECT COUNT(*) FROM email_deliveries WHERE status "
            + ("!= 'sent'" if drained else "= 'failed' OR attempts > 0 AND status != 'sent'")
        )
        if unsent:
            problems.append(f"{unsent} e-mails were not sent.")
        delivered = one("SELECT COUNT(*) FROM email_deliveries WHERE status = 'sent'")
        # A sent contact message is deleted together with its delivery.
        delivered += accepted.get("contact", 0) - one("SELECT COUNT(*) FROM contact_messages")
        # Stopping the server can interrupt the one message being sent.
        in_flight = 0 if drained else 1
        if not 0 <= sent_messages - delivered <= in_flight:
            problems.append(
                f"The mail server received {sent_messages} messages for {delivered} deliveries."
            )
    return problems
