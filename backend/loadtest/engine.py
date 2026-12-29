"""Virtual users, the request-rate cap and the recorded samples."""

import asyncio
from dataclasses import dataclass
import itertools
import ssl
from time import perf_counter

import httpx

from loadtest.guard import require_own_server

MAX_USERS = 200
MAX_RATE = 1000
MAX_STAGE_SECONDS = 600


def check_limits(stages: list[int], duration: float, max_rps: float) -> None:
    if not stages or not all(1 <= users <= MAX_USERS for users in stages):
        raise ValueError(f"Concurrency must be between 1 and {MAX_USERS} virtual users.")
    if not 1 <= duration <= MAX_STAGE_SECONDS:
        raise ValueError(f"A stage lasts between 1 and {MAX_STAGE_SECONDS} seconds.")
    if not 1 <= max_rps <= MAX_RATE:
        raise ValueError(f"The request rate cap must be between 1 and {MAX_RATE} per second.")


@dataclass(frozen=True)
class Sample:
    stage: str
    name: str
    kind: str  # read, write or page
    milliseconds: float
    status: int  # 0 when no answer arrived
    expected: bool
    error: str = ""  # why there was no answer


class RateLimiter:
    """Spreads requests out so that the whole run never exceeds the cap."""

    def __init__(self, per_second: float) -> None:
        self._gap = 1 / per_second
        self._next = 0.0

    async def wait(self) -> None:
        loop = asyncio.get_running_loop()
        slot = max(loop.time(), self._next)
        self._next = slot + self._gap
        await asyncio.sleep(max(0.0, slot - loop.time()))


class Run:
    """What all virtual users of one run share."""

    def __init__(self, api: str, ports: set[int], max_rps: float, web: str | None = None) -> None:
        self.api, self.web, self.ports = api, web, ports
        self.limiter = RateLimiter(max_rps)
        self.samples: list[Sample] = []
        self.stage = "setup"
        # Writes the server accepted, compared with the database afterwards.
        self.accepted = {"votes": 0, "feedback": 0, "posts": 0}
        self._numbers = itertools.count(1)
        # One for all clients: loading the certificate store for each of them
        # stalls the runner for seconds, and every measurement with it.
        self._ssl = ssl.create_default_context()

    def number(self) -> int:
        return next(self._numbers)

    def address(self) -> str:
        """A new synthetic client address, for the one-per-IP rules."""
        number = self.number()
        return f"10.{(number >> 16) & 255}.{(number >> 8) & 255}.{number & 255}"

    async def _guard(self, request: httpx.Request) -> None:
        require_own_server(str(request.url), self.ports)

    def client(self, cookies: httpx.Cookies | None = None) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self.api,
            cookies=cookies,
            timeout=15,
            follow_redirects=False,
            trust_env=False,  # a proxy from the shell must not see these requests
            verify=self._ssl,
            # uvicorn closes a connection idle for 5 s. Dropping it first avoids
            # sending on a socket that is just being closed.
            limits=httpx.Limits(keepalive_expiry=2),
            event_hooks={"request": [self._guard]},
        )

    async def call(
        self,
        client: httpx.AsyncClient,
        name: str,
        method: str,
        url: str,
        *,
        expect: tuple[int, ...] = (200,),
        kind: str | None = None,
        **options,
    ) -> httpx.Response | None:
        """Send once, never retry: a repeated write could be applied twice."""
        await self.limiter.wait()
        kind = kind or ("read" if method == "GET" else "write")
        started = perf_counter()
        error = ""
        try:
            response = await client.request(method, url, **options)
            status = response.status_code
        except httpx.HTTPError as failure:
            response, status, error = None, 0, type(failure).__name__
        self.samples.append(Sample(
            self.stage, name, kind, (perf_counter() - started) * 1000, status, status in expect, error,
        ))
        return response if status in expect else None
