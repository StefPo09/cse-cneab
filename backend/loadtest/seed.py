"""Disposable data for one run. Imported only by the throwaway server process."""

from datetime import datetime, timedelta, timezone
import secrets

from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.passwords import hash_password_sync
from app.core.timezones import romanian_now
from app.models.document import Document
from app.models.event import Event
from app.models.faq import Faq
from app.models.feedback import Feedback
from app.models.notification import Notification
from app.models.poll import Poll, PollOption
from app.models.post import Post
from app.models.team_member import TeamMember
from app.models.user import User
from loadtest.seed_counts import COUNTS

ROLES = (
    "admin", "admin", "president", "vice_president", "vice_president", "vice_president", "secretary",
)
_WORDS = "consiliu elevi proiect concurs voluntariat burse examene bal sport cultură bibliotecă".split()


def _text(index: int, words: int) -> str:
    return " ".join(_WORDS[(index * 7 + position * 3) % len(_WORDS)] for position in range(words))


async def seed() -> dict:
    """Fill the migrated database and describe what the journeys need to know."""
    now = datetime.now(timezone.utc)
    local = romanian_now().replace(tzinfo=None, microsecond=0)
    password = secrets.token_urlsafe(18)
    password_hash = hash_password_sync(password)
    accounts = []
    async with SessionLocal() as db:
        members = list(await db.scalars(
            select(TeamMember).where(TeamMember.is_active.is_(True)).order_by(TeamMember.id)
        ))
        free = iter(members)
        users = []
        for number, role in enumerate(ROLES, start=1):
            username = f"loadtest_{number}"
            user = User(
                username=username,
                username_key=username,
                password_hash=password_hash,
                first_name="Test",
                last_name=f"Sarcină {number}",
                email=f"{username}@example.com",
                role=role,
                member_id=None if role == "admin" else next(free).id,
                is_active=True,
                must_change_password=False,
            )
            users.append(user)
            accounts.append({"username": username, "password": password, "role": role})
        db.add_all(users)
        await db.flush()

        posts = [
            Post(
                title=f"Articol {index}: {_text(index, 4)}",
                slug=f"articol-{index}",
                excerpt=_text(index, 20),
                content=_text(index, 400),
                post_type="impact" if index % 5 == 0 else "news",
                status="published" if index % 20 else "draft",
                published_at=now - timedelta(hours=index),
                tags=["proiecte"] if index % 3 == 0 else [],
            )
            for index in range(1, COUNTS["posts"] + 1)
        ]
        events = [
            Event(
                title=f"Eveniment {index}: {_text(index, 3)}",
                slug=f"eveniment-{index}",
                description=_text(index, 150),
                location="Sala festivă",
                starts_at=local + timedelta(days=index - COUNTS["events"] // 2),
                status="published",
            )
            for index in range(1, COUNTS["events"] + 1)
        ]
        documents = [
            Document(
                title=f"Document {index}: {_text(index, 3)}",
                description=_text(index, 20),
                category="Regulamente",
                file_url=f"https://example.com/documente/{index}.pdf",
                is_public=True,
            )
            for index in range(1, COUNTS["documents"] + 1)
        ]
        faqs = [
            Faq(
                question=f"Întrebarea {index}: {_text(index, 5)}?",
                answer=_text(index, 60),
                category="about",
                display_order=index,
                status="published",
            )
            for index in range(1, COUNTS["faqs"] + 1)
        ]
        polls = [
            Poll(
                question=f"Sondaj de test {index}",
                status="open",
                options=[PollOption(text=f"Varianta {number}") for number in range(1, 5)],
            )
            for index in range(1, COUNTS["polls"] + 1)
        ]
        feedback = [
            Feedback(category="general", message=_text(index, 30))
            for index in range(1, COUNTS["feedback"] + 1)
        ]
        notifications = [
            Notification(
                user_id=user.id,
                title="Notificare de test",
                message=_text(index, 10),
                priority="normal",
                kind="new",
                href="/admin#continut",
            )
            for user in users
            for index in range(1, 41)
        ]
        db.add_all([*posts, *events, *documents, *faqs, *polls, *feedback, *notifications])
        await db.commit()
        published = [post for post in posts if post.status == "published"]
        return {
            "accounts": accounts,
            "news_slugs": [post.slug for post in published if post.post_type == "news"][:50],
            "event_slugs": [event.slug for event in events][-50:],
            "member_ids": [member.id for member in members],
            "polls": [
                {"id": poll.id, "options": [option.id for option in poll.options]} for poll in polls
            ],
            "dataset": {**COUNTS, "accounts": len(users), "notifications": len(notifications)},
        }
