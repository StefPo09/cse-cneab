# Plan 11 — Realistic concurrency and load testing

## Goal
Understand how the public website, FastAPI backend and SQLite database behave under realistic concurrent use, identify the first bottlenecks and establish repeatable performance baselines.

## Repository context
The backend uses FastAPI with SQLAlchemy async and SQLite. SQLite is configured with WAL mode, foreign-key enforcement and a busy timeout. The repository already has functional CI coverage and a separate plan for SQLite profiling and maintenance. This plan adds controlled workload testing; it does not presume SQLite must be replaced.

## Decisions (revised against the current code)
- **Tool:** a small runner in `backend/loadtest/` on `asyncio` and `httpx` (already a development dependency). No k6, Locust or `psutil`.
- **No external target.** On the production host the API also listens on loopback, so checking the hostname is not enough. The runner always starts its own API on a free loopback port, with a temporary database, media directory and fake SMTP server, takes no base URL, and refuses any request outside the servers it started.
- **Environment:** the server runs with `ENVIRONMENT=test`, so `backend/.env` is never read; settings inherited from the shell are removed.
- **Identities:** uvicorn trusts `X-Forwarded-For` from loopback, so each synthetic voter and sender has its own address and the one-vote and feedback limits stay as they are.
- **Server measurements** (CPU, peak memory, busy/locked errors, slow statements) come from a route that only the load-test launcher adds. The application itself gains no endpoint.
- **Email queue:** the launcher shortens the worker interval so a short run drains the queue; production values are reported, not changed.
- **Observability:** plan 08 is not merged, so results do not depend on request IDs.
- **Frontend:** optional `--frontend` drives the public pages through `next start` on an existing build.
- **CI:** a bounded `load-smoke` group in `scripts/check.py`; the longer mixed profile runs in a separate workflow, weekly and on demand.
- **Fixes:** defects the workload proves (for example concurrent writes ending in 500) are fixed here; tuning is only proposed, with its measurement.

## Scope
1. Define representative user journeys and safe test data.
2. Create a repeatable, isolated load-test environment that cannot target production accidentally.
3. Measure baseline latency, throughput, error rates and resource use at gradually increasing concurrency.
4. Exercise read-heavy public traffic and carefully selected write-heavy workflows.
5. Identify database lock contention, slow queries, connection/resource limits and frontend/backend bottlenecks.
6. Establish practical performance thresholds and document capacity assumptions.
7. Add a small, stable smoke workload to CI where appropriate; keep heavier tests scheduled or manually triggered.

## Workload scenarios
- Multiple visitors loading the homepage and browsing published news, events, team profiles and documents.
- Visitors opening poll pages and submitting votes in a controlled test dataset.
- Staff test accounts accessing dashboard views and reading notifications.
- Concurrent but valid content updates using isolated administrator test accounts.
- Background email queue processing alongside ordinary reads and writes, using a fake mail transport.
- Mixed traffic that reflects a plausible public-to-admin usage ratio.

Do not use real student information, real credentials or live notification recipients.

## Implementation guidance
- Use an established load-testing tool only if it can be configured safely and maintained easily; avoid adding a large dependency for a one-off test.
- Take no target URL; drive only servers the runner started, and fail closed on anything else.
- Seed disposable records and reset the test database between runs.
- Start at low concurrency and increase gradually; define a maximum request rate and duration.
- Avoid generating unbounded data or running destructive tests against shared environments.
- Measure p50, p95 and p99 latency, throughput, status/error rates, CPU, memory, database size and SQLite busy/locked errors.
- Separate cold-start effects from steady-state measurements.
- Test idempotency and transaction correctness for writes; do not blindly replay non-idempotent actions.
- Use unique test identities and poll fixtures so vote constraints are tested without corrupting real data.
- Keep test email delivery mocked or directed to a controlled sink.
- Document the exact hardware, runtime, dataset size, configuration and concurrency so results are comparable.
- Do not use a single synthetic result to justify a database migration. Combine repeated tests with production observations.

## Tests and validation
- A safety test proves production URLs, and any server the runner did not start, are rejected.
- Test fixtures are isolated and cleaned up reliably.
- Read-heavy and mixed workloads complete without unexpected 5xx responses.
- Concurrent writes preserve data integrity and do not duplicate non-idempotent operations.
- Poll vote constraints and role permissions remain enforced.
- Database lock/busy events are captured and reported.
- Test results include percentile latency and error rate, not only average response time.
- CI smoke tests are bounded and do not destabilize normal functional CI.

## Acceptance criteria
- The team has a repeatable non-production load profile for key user journeys.
- Bottlenecks and safe tested concurrency ranges are documented.
- Any proposed optimization is linked to measured evidence.
- Tests cannot accidentally target or modify production data.
- Existing functional and security guarantees remain intact.

## Out of scope
- Stress testing or denial-of-service testing against the live public website.
- Automatically scaling or changing production infrastructure.
- Migrating databases based only on synthetic load results.
- Sending real emails or using real student accounts in test runs.
