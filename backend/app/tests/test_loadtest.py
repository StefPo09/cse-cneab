"""The load-test tool itself. A real run is the `load-smoke` group of scripts/check.py."""

import asyncio
from contextlib import closing
import smtplib
import sqlite3
from email.message import EmailMessage
from pathlib import Path

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError

from app.core.config import Settings
from app.core.db import Base
import app.models  # noqa: F401
from loadtest.__main__ import parse
from loadtest.engine import RateLimiter, Run, Sample, check_limits
from loadtest.guard import UnsafeTarget, child_environment, require_own_server
from loadtest.instrumentation import DatabaseStats, peak_memory_bytes
from loadtest.integrity import pending_emails, verify
from loadtest.report import percentile, summarize_stage
from loadtest.server import require_disposable
from loadtest.sink import MailSink

OWN_PORT = 50123


@pytest.mark.parametrize("url", [
    "https://cse-cneab.adv.ro/api/v1/feedback",
    f"http://cse-cneab.adv.ro:{OWN_PORT}/",
    "http://127.0.0.1:8000/api/v1/posts",  # the production API, on its own host
    "http://localhost:3005/",
    f"http://localhost:{OWN_PORT}/",
    f"http://10.0.0.5:{OWN_PORT}/",
    f"https://127.0.0.1:{OWN_PORT}/",
    f"http://127.0.0.1:{OWN_PORT}@cse-cneab.adv.ro/",
    f"http://cse-cneab.adv.ro@127.0.0.1:{OWN_PORT}/",
    "http://127.0.0.1:port/",
])
def test_only_servers_started_by_the_run_are_accepted(url: str) -> None:
    with pytest.raises(UnsafeTarget):
        require_own_server(url, {OWN_PORT})


def test_the_client_refuses_a_production_address_before_sending() -> None:
    async def send() -> None:
        run = Run(f"http://127.0.0.1:{OWN_PORT}", {OWN_PORT}, max_rps=10)
        async with run.client() as client:
            await run.call(client, "x", "POST", "https://cse-cneab.adv.ro/api/v1/feedback")

    with pytest.raises(UnsafeTarget):
        asyncio.run(send())


@pytest.mark.parametrize("option", ["--base-url", "--url", "--target", "--host"])
def test_there_is_no_option_to_choose_a_target(option: str) -> None:
    with pytest.raises(SystemExit):
        parse([option, "https://cse-cneab.adv.ro"])


def test_settings_of_the_shell_never_reach_the_server() -> None:
    shell = {name.upper(): "production value" for name in Settings.model_fields}
    shell["Path"] = "/bin"
    result = child_environment(shell, ENVIRONMENT="test")
    assert result == {"Path": "/bin", "ENVIRONMENT": "test"}


def test_the_server_only_fills_a_new_database_in_its_own_folder(tmp_path: Path) -> None:
    def settings(database: Path, environment: str = "test") -> dict[str, str]:
        return {
            "ENVIRONMENT": environment,
            "LOADTEST_DIR": str(tmp_path / "run"),
            "DATABASE_URL": f"sqlite+aiosqlite:///{database.as_posix()}",
        }

    own = tmp_path / "run" / "loadtest.sqlite3"
    own.parent.mkdir()
    assert require_disposable(settings(own)) == own.resolve()
    for refused in (settings(tmp_path / "cse_cneab.db"), settings(own, "production"), {}):
        with pytest.raises(SystemExit):
            require_disposable(refused)
    own.touch()
    with pytest.raises(SystemExit):
        require_disposable(settings(own))


@pytest.mark.parametrize(("stages", "duration", "max_rps"), [
    ([], 30, 100), ([0], 30, 100), ([201], 30, 100), ([1], 0, 100), ([1], 601, 100),
    ([1], 30, 0), ([1], 30, 1001),
])
def test_runs_are_bounded(stages: list[int], duration: float, max_rps: float) -> None:
    with pytest.raises(ValueError):
        check_limits(stages, duration, max_rps)


def test_percentiles_and_stage_verdict() -> None:
    values = [float(number) for number in range(1, 101)]
    assert [percentile(values, part) for part in (0.5, 0.95, 0.99)] == [50, 95, 99]
    assert percentile([7.0], 0.99) == 7

    def stage(milliseconds: float, expected: bool = True) -> dict:
        return summarize_stage([Sample("s", "feed", "read", milliseconds, 200, expected)], 2)

    assert stage(100)["within_budget"] and stage(100)["requests_per_second"] == 0.5
    assert not stage(600)["within_budget"]
    assert not stage(100, expected=False)["within_budget"]
    assert stage(100, expected=False)["error_rate"] == 1


def test_the_request_rate_is_capped() -> None:
    async def measure() -> float:
        limiter = RateLimiter(50)
        loop = asyncio.get_running_loop()
        started = loop.time()
        await asyncio.gather(*(limiter.wait() for _ in range(11)))
        return loop.time() - started

    # Ten gaps of 20 ms; on Windows a timer may fire one clock tick (16 ms) early.
    assert asyncio.run(measure()) >= 0.18


def test_the_fake_mail_server_counts_what_it_is_given() -> None:
    def send(port: int) -> None:
        message = EmailMessage()
        message["From"], message["To"] = "a@example.com", "b@example.com"
        message["Subject"] = "Test cu diacritice: șțăîâ"
        message.set_content("Primul rând\n.\nUltimul rând")
        with smtplib.SMTP("127.0.0.1", port, timeout=5, local_hostname="example.com") as server:
            server.send_message(message)
            server.send_message(message)

    async def run() -> MailSink:
        async with MailSink() as sink:
            await asyncio.to_thread(send, sink.port)
        return sink

    sink = asyncio.run(run())
    assert sink.messages == 2 and sink.recipients == {"b@example.com"}


def test_damaged_data_is_reported(tmp_path: Path) -> None:
    database = tmp_path / "check.sqlite3"
    engine = create_engine(f"sqlite:///{database.as_posix()}")
    Base.metadata.create_all(engine)
    engine.dispose()
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("INSERT INTO polls (id, question, status) VALUES (1, 'q', 'open')")
        connection.execute(
            "INSERT INTO poll_options (id, poll_id, text, vote_count) VALUES (1, 1, 'a', 3)"
        )
    problems = " ".join(verify(database, {"votes": 1, "feedback": 0, "posts": 0}, sent_messages=2))
    assert "count that differs" in problems
    assert "votes: 1 accepted, but 0 stored" in problems
    assert "received 2 messages for 0 deliveries" in problems


def test_a_queued_email_is_backlog_and_a_failed_one_is_not(tmp_path: Path) -> None:
    database = tmp_path / "queue.sqlite3"
    engine = create_engine(f"sqlite:///{database.as_posix()}")
    Base.metadata.create_all(engine)
    engine.dispose()
    nothing = {"votes": 0, "feedback": 0, "posts": 0}

    def emails(drained: bool) -> str:
        problems = verify(database, nothing, sent_messages=0, drained=drained)
        return " ".join(problem for problem in problems if "e-mails" in problem)

    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute(
            "INSERT INTO email_deliveries (notification_id, status, attempts, created_at,"
            " next_attempt_at) VALUES (1, 'pending', 0, '2027-01-01', '2027-01-01')"
        )
    assert pending_emails(database) == 1
    assert emails(drained=False) == ""
    assert emails(drained=True) == "1 e-mails were not sent."
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("UPDATE email_deliveries SET attempts = 1")
    assert emails(drained=False) == "1 e-mails were not sent."


@pytest.mark.parametrize(("arguments", "seconds"), [
    ([], 1), (["--profile", "mixed"], 15), (["--profile", "writes", "--email-interval", "3"], 3),
])
def test_capacity_profiles_keep_the_production_email_pace(arguments, seconds) -> None:
    assert parse(arguments).email_interval == seconds


def test_busy_errors_and_statements_are_recorded(tmp_path: Path) -> None:
    database = tmp_path / "busy.sqlite3"
    with closing(sqlite3.connect(database)) as holder:
        holder.execute("CREATE TABLE item (value TEXT)")
        engine = create_engine(f"sqlite:///{database.as_posix()}", connect_args={"timeout": 0})
        stats = DatabaseStats()
        stats.attach(engine)
        with engine.connect() as connection:
            connection.execute(text("SELECT value FROM item WHERE value = :v"), {"v": "private"})
        holder.execute("BEGIN EXCLUSIVE")
        with pytest.raises(OperationalError), engine.begin() as connection:
            connection.execute(text("INSERT INTO item VALUES ('x')"))
        holder.rollback()
        engine.dispose()
    assert stats.busy_errors == 1
    assert stats.busy_statements == {"INSERT INTO item VALUES ('x')": 1}
    assert [item["statement"] for item in stats.slowest()] == ["SELECT value FROM item WHERE value = ?"]
    assert peak_memory_bytes() > 1_000_000


def test_a_refused_answer_is_recorded_and_not_sent_again() -> None:
    calls = []

    async def answer(request: httpx.Request) -> httpx.Response:
        calls.append(request.method)
        return httpx.Response(500)

    async def send() -> Run:
        run = Run(f"http://127.0.0.1:{OWN_PORT}", {OWN_PORT}, max_rps=100)
        async with httpx.AsyncClient(transport=httpx.MockTransport(answer), base_url=run.api) as client:
            assert await run.call(client, "create", "POST", "/x", expect=(201,)) is None
        return run

    run = asyncio.run(send())
    assert calls == ["POST"]
    assert [(sample.status, sample.expected) for sample in run.samples] == [(500, False)]
