"""python -m loadtest [--profile smoke|read|writes|mixed] (see reference/load-testing.md)."""

import argparse
import asyncio
from contextlib import closing
import json
import os
from pathlib import Path
import platform
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
from time import perf_counter

import httpx

from loadtest.engine import Run, check_limits
from loadtest.guard import HOST, child_environment
from loadtest.integrity import pending_emails, verify
from loadtest.journeys import PROFILES, SMOKE_JOURNEYS, VirtualUser
from loadtest.report import markdown, summarize, summarize_stage
from loadtest.rules import check_rules
from loadtest.sink import MailSink

BACKEND = Path(__file__).resolve().parent.parent
FRONTEND = BACKEND.parent / "frontend"
SMOKE_USERS = 8
SMOKE_ROUNDS = 2
# Generous on purpose: shared CI runners are slow and uneven.
SMOKE_P95_MS = 5000


def free_port() -> int:
    with closing(socket.socket()) as listener:
        listener.bind((HOST, 0))
        return listener.getsockname()[1]


async def wait_for(url: str, process: subprocess.Popen, log: Path) -> None:
    async with httpx.AsyncClient(trust_env=False, verify=ssl.create_default_context()) as client:
        for _ in range(600):
            if process.poll() is not None:
                break
            try:
                if (await client.get(url)).status_code == 200:
                    return
            except httpx.HTTPError:
                pass
            await asyncio.sleep(0.2)
    tail = log.read_text(encoding="utf-8", errors="replace")[-4000:]
    raise RuntimeError(f"A server did not start. Last output:\n{tail}")


def stop(process: subprocess.Popen) -> None:
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


async def sign_in(run: Run, manifest: dict) -> list[tuple[str, httpx.Cookies]]:
    """One session per staff account, one after another like real people."""
    sessions = []
    for account in manifest["accounts"]:
        async with run.client() as client:
            response = await run.call(
                client, "sign in", "POST", "/api/v1/auth/login",
                json={"username": account["username"], "password": account["password"]},
            )
            if response is None:
                raise RuntimeError(f"The test account {account['username']} could not sign in.")
            sessions.append((account["role"], httpx.Cookies(client.cookies)))
    return sessions


async def run_stage(run: Run, users: list[VirtualUser], profile: str, seconds: float, think: float):
    started = perf_counter()

    async def fixed(user: VirtualUser) -> None:
        for _ in range(SMOKE_ROUNDS):
            for journey in SMOKE_JOURNEYS:
                await getattr(user, journey)()

    async def timed(user: VirtualUser) -> None:
        names, weights = zip(*PROFILES[profile].items())
        # Not all at the same instant.
        await asyncio.sleep(user.random.uniform(0, think))
        while perf_counter() - started < seconds:
            await getattr(user, user.random.choices(names, weights)[0])()
            await asyncio.sleep(user.random.uniform(0.5 * think, 1.5 * think))

    await asyncio.gather(*((fixed if profile == "smoke" else timed)(user) for user in users))
    return perf_counter() - started


async def execute(options: argparse.Namespace, work: Path, processes: list[subprocess.Popen]) -> dict:
    database = work / "loadtest.sqlite3"
    api_port, web_port = free_port(), free_port()
    api = f"http://{HOST}:{api_port}"
    web = f"http://{HOST}:{web_port}" if options.frontend else None

    async with MailSink() as sink:
        log = work / "api.log"
        environment = child_environment(
            os.environ,
            ENVIRONMENT="test",
            PYTHONPATH=str(BACKEND),
            PYTHONUTF8="1",
            LOADTEST_DIR=str(work),
            LOADTEST_PORT=str(api_port),
            DATABASE_URL=f"sqlite+aiosqlite:///{database.as_posix()}",
            MEDIA_DIR=str(work / "media"),
            BACKUP_DIR=str(work / "backups"),
            AUTH_SECRET_KEY=os.urandom(32).hex(),
            SMTP_HOST=HOST,
            SMTP_PORT=str(sink.port),
            SMTP_STARTTLS="false",
            SMTP_FROM_EMAIL="loadtest@example.com",
            # The real mailbox must not appear even in a throwaway run.
            CONTACT_EMAIL="contact@example.com",
            LOADTEST_EMAIL_INTERVAL=str(options.email_interval),
        )
        with log.open("w", encoding="utf-8") as output:
            server = subprocess.Popen(
                [sys.executable, "-m", "loadtest.server"],
                cwd=work, env=environment, stdout=output, stderr=subprocess.STDOUT,
            )
        processes.append(server)
        await wait_for(f"{api}/__loadtest__/manifest", server, log)

        if web:
            web_log = work / "web.log"
            with web_log.open("w", encoding="utf-8") as output:
                frontend = subprocess.Popen(
                    [shutil.which("node"), "node_modules/next/dist/bin/next", "start",
                     "--hostname", HOST, "--port", str(web_port)],
                    cwd=FRONTEND,
                    env=child_environment(os.environ, BACKEND_URL=api, SITE_URL=web,
                                          NEXT_TELEMETRY_DISABLED="1"),
                    stdout=output, stderr=subprocess.STDOUT,
                )
            processes.append(frontend)
            await wait_for(f"{web}/confidentialitate", frontend, web_log)

        ports = {api_port, web_port} if web else {api_port}
        run = Run(api, ports, options.max_rps, web)
        async with run.client() as client:
            manifest = (await client.get("/__loadtest__/manifest")).json()
        sessions = await sign_in(run, manifest)

        run.stage = "cold"
        first = VirtualUser(run, manifest, sessions, seed=0)
        for journey in SMOKE_JOURNEYS:
            await getattr(first, journey)()
        await first.close()

        smoke = options.profile == "smoke"
        stages = []
        for count in [SMOKE_USERS] if smoke else options.stages:
            run.stage = f"users-{count}-{len(stages)}"
            users = [VirtualUser(run, manifest, sessions, seed=number) for number in range(1, count + 1)]
            try:
                seconds = await run_stage(run, users, options.profile, options.duration, options.think)
            finally:
                for user in users:
                    await user.close()
            samples = [sample for sample in run.samples if sample.stage == run.stage]
            stages.append({"users": count, **summarize_stage(samples, seconds)})
            print(
                f"{count:>4} users: {stages[-1]['requests']} requests, "
                f"p95 {stages[-1]['p95_ms']} ms, {stages[-1]['errors']} errors", flush=True,
            )

        run.stage = "rules"
        rules = await check_rules(run, manifest, sessions)

        for _ in range(90 if smoke else 0):
            if pending_emails(database) == 0:
                break
            await asyncio.sleep(1)

        async with run.client() as client:
            server_stats = (await client.get("/__loadtest__/stats")).json()
            await client.post("/__loadtest__/shutdown")
        await asyncio.to_thread(stop, server)

        database_bytes = sum(path.stat().st_size for path in work.glob("loadtest.sqlite3*"))
        backlog = pending_emails(database)
        integrity = verify(database, run.accepted, sink.messages, drained=smoke)
        strangers = sorted(name for name in sink.recipients if not name.endswith("@example.com"))

    failures = [f"Rule broken: {rule['name']} {rule['statuses']}" for rule in rules if not rule["passed"]]
    failures += integrity
    unexpected: dict[str, int] = {}
    for sample in run.samples:
        if not sample.expected:
            key = f"{sample.name} -> {sample.status or sample.error}"
            unexpected[key] = unexpected.get(key, 0) + 1
    failures += [f"Unexpected answer: {key} ({count} times)" for key, count in unexpected.items()]
    if server_stats["busy_errors"]:
        failures.append(f"SQLite reported busy or locked {server_stats['busy_errors']} times.")
    if strangers:
        failures.append(f"E-mail addressed outside example.com: {', '.join(strangers)}")
    if smoke and stages[0]["p95_ms"] > SMOKE_P95_MS:
        failures.append(f"95th percentile above {SMOKE_P95_MS} ms.")

    return {
        "profile": options.profile,
        "environment": {
            "platform": platform.platform(),
            "cpus": os.cpu_count(),
            "python": platform.python_version(),
            "sqlite": sqlite3.sqlite_version,
        },
        "config": {
            "think_seconds": 0 if smoke else options.think,
            "max_rps": options.max_rps,
            "stage_seconds": None if smoke else options.duration,
            "frontend": "yes" if web else "no",
            "email_worker_interval_seconds": options.email_interval,
        },
        "dataset": manifest["dataset"],
        "cold": summarize([sample for sample in run.samples if sample.stage == "cold"]),
        "stages": stages,
        "rules": rules,
        "server": server_stats,
        "database_mb": round(database_bytes / 1024 / 1024, 1),
        "emails_sent": sink.messages,
        "emails_waiting": backlog,
        "failures": failures,
    }


def parse(arguments: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m loadtest",
        description="Load-test a throwaway copy of the API. There is no target option on purpose.",
        allow_abbrev=False,
    )
    parser.add_argument("--profile", choices=["smoke", *PROFILES], default="smoke")
    parser.add_argument(
        "--stages", type=lambda text: [int(part) for part in text.split(",")], default=[1, 5, 10, 25, 50],
        help="virtual users per stage, for example 1,10,50",
    )
    parser.add_argument("--duration", type=float, default=30, help="seconds per stage")
    parser.add_argument("--think", type=float, default=1.0, help="average pause between journeys, seconds")
    parser.add_argument("--max-rps", type=float, default=200, help="cap on requests per second")
    parser.add_argument(
        "--email-interval", type=float,
        help="seconds between e-mail batches (default: 1 for smoke, else 15 as in production)",
    )
    parser.add_argument("--frontend", action="store_true", help="also load pages; needs `npm run build`")
    parser.add_argument("--report-dir", type=Path, help="where to write report.json and report.md")
    options = parser.parse_args(arguments)
    if options.email_interval is None:
        options.email_interval = 1 if options.profile == "smoke" else 15
    try:
        check_limits(options.stages, options.duration, options.max_rps)
        if not 0 <= options.think <= 60:
            raise ValueError("The pause between journeys is between 0 and 60 seconds.")
        if options.frontend and not (FRONTEND / ".next" / "BUILD_ID").is_file():
            raise ValueError("--frontend needs a production build: run `npm run build` in frontend/.")
    except ValueError as error:
        parser.error(str(error))
    return options


def main() -> int:
    options = parse()
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    processes: list[subprocess.Popen] = []
    with tempfile.TemporaryDirectory(prefix="cse-cneab-load-", ignore_cleanup_errors=True) as directory:
        work = Path(directory).resolve()
        try:
            report = asyncio.run(execute(options, work, processes))
        finally:
            for process in processes:
                if process.poll() is None:
                    process.terminate()
                    stop(process)
            if options.report_dir:
                options.report_dir.mkdir(parents=True, exist_ok=True)
                for log in work.glob("*.log"):
                    shutil.copy(log, options.report_dir / log.name)
    text = markdown(report)
    if options.report_dir:
        options.report_dir.mkdir(parents=True, exist_ok=True)
        (options.report_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        (options.report_dir / "report.md").write_text(text, encoding="utf-8")
    print(text)
    return 1 if report["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
