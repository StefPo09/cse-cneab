"""What visitors and staff do. Each journey is one pass through a few pages."""

import asyncio
import random

from loadtest.engine import Run

SEARCH_TERMS = ("concurs", "bal", "voluntariat", "burse", "consiliu")


class VirtualUser:
    def __init__(self, run: Run, manifest: dict, sessions: list[tuple[str, object]], seed: int) -> None:
        self.run, self.manifest = run, manifest
        self.random = random.Random(seed)
        self.anonymous = run.client()
        # (role, client) for every staff account signed in during setup.
        self.staff_clients = [(role, run.client(cookies)) for role, cookies in sessions]

    async def close(self) -> None:
        await self.anonymous.aclose()
        for _, client in self.staff_clients:
            await client.aclose()

    async def get(self, name: str, url: str, client=None, **options):
        return await self.run.call(client or self.anonymous, name, "GET", url, **options)

    async def page(self, path: str, name: str) -> None:
        if self.run.web:
            await self.get(f"page {name}", f"{self.run.web}{path}", kind="page")

    async def visitor(self) -> None:
        await self.page("/", "/")
        # The homepage asks for these together, like a browser does.
        await asyncio.gather(
            self.get("news feed", "/api/v1/posts/feed?type=news&active=true&limit=3"),
            self.get("events feed", "/api/v1/events/feed?when=upcoming&limit=3"),
            self.get("team", "/api/v1/team-members?active_only=true&limit=12"),
            self.get("presentation", "/api/v1/team-presentation"),
        )
        section = self.random.choice(("news", "events", "documents", "team", "search", "faq"))
        if section == "news":
            slug = self.random.choice(self.manifest["news_slugs"])
            await self.page("/noutati", "/noutati")
            await self.get("news list", "/api/v1/posts/feed?type=news")
            await self.page(f"/noutati/{slug}", "/noutati/[slug]")
            await self.get("article", f"/api/v1/posts/by-slug/{slug}?type=news")
        elif section == "events":
            slug = self.random.choice(self.manifest["event_slugs"])
            await self.page("/evenimente", "/evenimente")
            await self.get("events list", "/api/v1/events/feed?when=past")
            await self.page(f"/evenimente/{slug}", "/evenimente/[slug]")
            await self.get("event", f"/api/v1/events/by-slug/{slug}")
        elif section == "documents":
            await self.page("/documente", "/documente")
            await self.get("documents", "/api/v1/documents/feed")
        elif section == "team":
            member = self.random.choice(self.manifest["member_ids"])
            await self.page("/echipa", "/echipa")
            await self.get("member", f"/api/v1/team-members/{member}")
        elif section == "search":
            await self.get("search", f"/api/v1/search?q={self.random.choice(SEARCH_TERMS)}")
        else:
            await self.get("faq", "/api/v1/faq")

    async def voter(self) -> None:
        await self.page("/sondaje", "/sondaje")
        address = {"X-Forwarded-For": self.run.address()}
        await self.get("open polls", "/api/v1/polls", headers=address)
        poll = self.random.choice(self.manifest["polls"])
        url = f"/api/v1/polls/{poll['id']}/options/{self.random.choice(poll['options'])}/vote"
        if await self.run.call(self.anonymous, "vote", "POST", url, headers=address):
            self.run.accepted["votes"] += 1
            # A second click must be refused, not counted.
            await self.run.call(
                self.anonymous, "repeated vote", "POST", url, headers=address, expect=(409,)
            )

    async def sender(self) -> None:
        response = await self.run.call(
            self.anonymous,
            "feedback",
            "POST",
            "/api/v1/feedback",
            # A new visitor each time: no cookie, so the daily limit of one
            # browser is not reached.
            headers={"X-Forwarded-For": self.run.address(), "Cookie": ""},
            json={"category": "general", "message": "Mesaj de test trimis de testul de sarcină."},
            expect=(201,),
        )
        if response:
            self.run.accepted["feedback"] += 1

    async def staff(self) -> None:
        role, client = self.random.choice(self.staff_clients)
        await self.get("session", "/api/v1/auth/me", client)
        response = await self.get("notifications", "/api/v1/notifications", client)
        await self.get("panel posts", "/api/v1/posts?limit=100", client)
        await self.get("panel messages", "/api/v1/feedback?limit=50", client)
        unread = [item for item in (response.json() if response else []) if not item["read_at"]]
        if unread:
            item = self.random.choice(unread)
            await self.run.call(
                client, "mark read", "POST", f"/api/v1/notifications/{item['id']}/read"
            )

    async def editor(self) -> None:
        client = self.random.choice([item for role, item in self.staff_clients if role == "admin"])
        number = self.run.number()
        created = await self.run.call(
            client, "create post", "POST", "/api/v1/posts", expect=(201,),
            json={"title": f"Ciornă {number}", "slug": f"ciorna-{number}", "content": "Text de test."},
        )
        if created:
            self.run.accepted["posts"] += 1
            await self.run.call(
                client, "publish post", "PATCH", f"/api/v1/posts/{created.json()['id']}",
                json={"status": "published"},
            )


# Share of journeys of each kind.
PROFILES: dict[str, dict[str, float]] = {
    "read": {"visitor": 1},
    "writes": {"voter": 0.4, "sender": 0.3, "editor": 0.3},
    "mixed": {"visitor": 0.80, "voter": 0.08, "sender": 0.03, "staff": 0.07, "editor": 0.02},
}
# The smoke run does the same work every time instead of drawing at random.
SMOKE_JOURNEYS = ("visitor", "voter", "sender", "staff", "editor", "visitor")
