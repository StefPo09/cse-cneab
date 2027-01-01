"""Simultaneous writes that must not break a rule. Run after the load stages."""

import asyncio

from loadtest.engine import Run


async def _burst(run: Run, client, count: int, method: str, url: str, bodies=None, **options):
    """`count` requests at the same moment; returns the sorted statuses."""
    async def send(index: int) -> int:
        extra = {"json": bodies[index]} if bodies else {}
        response = await client.request(method, url, **options, **extra)
        return response.status_code

    return sorted(await asyncio.gather(*(send(index) for index in range(count))))


async def check_rules(run: Run, manifest: dict, sessions: list[tuple[str, object]]) -> list[dict]:
    results: list[dict] = []

    def record(name: str, expected: list[int], actual: list[int]) -> None:
        results.append({"name": name, "passed": actual == expected, "statuses": actual})

    clients = [(role, run.client(cookies)) for role, cookies in sessions]
    anonymous = run.client()
    admin = next(client for role, client in clients if role == "admin")
    secretary = next(client for role, client in clients if role == "secretary")
    try:
        poll = manifest["polls"][0]
        url = f"/api/v1/polls/{poll['id']}/options/{poll['options'][0]}/vote"
        statuses = await _burst(
            run, anonymous, 10, "POST", url, headers={"X-Forwarded-For": run.address()}
        )
        record("one vote per address, ten at once", [200] + [409] * 9, statuses)
        run.accepted["votes"] += statuses.count(200)

        statuses = await _burst(
            run, anonymous, 8, "POST", "/api/v1/feedback",
            headers={"X-Forwarded-For": run.address(), "Cookie": ""},
            bodies=[{"category": "general", "message": "Mesaj de test pentru limită."}] * 8,
        )
        record("five messages per address, eight at once", [201] * 5 + [429] * 3, statuses)
        run.accepted["feedback"] += statuses.count(201)

        # Many senders: every idea is taken, but the staff e-mails stop at the
        # site-wide cap, which the integrity check reads afterwards.
        responses = await asyncio.gather(*(
            anonymous.post(
                "/api/v1/feedback",
                headers={"X-Forwarded-For": run.address(), "Cookie": ""},
                json={"category": "general", "message": "Mesaj de test pentru limită."},
            )
            for _ in range(12)
        ))
        statuses = sorted(response.status_code for response in responses)
        record("many senders at once are never refused", [201] * 12, statuses)
        run.accepted["feedback"] += statuses.count(201)

        async with run.client() as browser:
            await browser.get("/api/v1/faq")  # receives the browser cookie
            responses = await asyncio.gather(*(
                browser.post(
                    "/api/v1/feedback",
                    headers={"X-Forwarded-For": run.address()},
                    json={"category": "general", "message": "Mesaj de test pentru limită."},
                )
                for _ in range(8)
            ))
        statuses = sorted(response.status_code for response in responses)
        record("five messages per browser and day, eight at once", [201] * 5 + [429] * 3, statuses)
        run.accepted["feedback"] += statuses.count(201)

        contact = {
            "name": "Test", "email": "test@example.com",
            "subject": "Test", "message": "Mesaj de test pentru limită.",
        }
        async with run.client() as browser:
            await browser.get("/api/v1/faq")
            address = {"X-Forwarded-For": run.address()}
            responses = await asyncio.gather(*(
                browser.post("/api/v1/contact", headers=address, json=contact)
                if index % 2 else
                browser.post(
                    "/api/v1/feedback", headers=address,
                    json={"category": "general", "message": "Mesaj de test pentru limită."},
                )
                for index in range(8)
            ))
        codes = [response.status_code for response in responses]
        # Only three refusals, so exactly five of the eight were taken.
        record("ideas and contact messages share the daily limit", [429] * 3,
               [code for code in codes if code not in (201, 202)])
        run.accepted["contact"] = codes.count(202)
        run.accepted["feedback"] += codes.count(201)

        record("anonymous cannot read notifications", [401], [
            (await anonymous.get("/api/v1/notifications")).status_code
        ])
        record("secretary cannot create posts", [403], [
            (await secretary.post(
                "/api/v1/posts",
                json={"title": "Interzis", "slug": "interzis", "content": "Text"},
            )).status_code
        ])

        post = {"title": "Aceeași adresă", "slug": "aceeasi-adresa", "content": "Text de test."}
        statuses = await _burst(run, admin, 6, "POST", "/api/v1/posts", bodies=[post] * 6)
        record("one post per slug, six at once", [201] + [409] * 5, statuses)
        run.accepted["posts"] += statuses.count(201)

        event = {
            "title": "Aceeași adresă", "slug": "aceeasi-adresa", "description": "Text de test.",
            "starts_at": "2027-05-01T10:00:00",
        }
        record("one event per slug, six at once", [201] + [409] * 5,
               await _burst(run, admin, 6, "POST", "/api/v1/events", bodies=[event] * 6))

        pinned = [
            {
                "title": f"Fixat {index}", "slug": f"fixat-{index}", "content": "Text de test.",
                "post_type": "impact", "status": "published", "is_pinned": True,
            }
            for index in range(6)
        ]
        statuses = await _burst(run, admin, 6, "POST", "/api/v1/posts", bodies=pinned)
        record("two pinned posts per section, six at once", [201] * 2 + [409] * 4, statuses)
        run.accepted["posts"] += statuses.count(201)
    finally:
        await anonymous.aclose()
        for _, client in clients:
            await client.aclose()
    return results
