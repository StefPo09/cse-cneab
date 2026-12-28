# Plan 11 — Realistic concurrency and load testing

## Goal
Understand how the public website, FastAPI backend and SQLite database behave under realistic concurrent use, identify the first bottlenecks and establish repeatable performance baselines.

## Repository context
The backend uses FastAPI with SQLAlchemy async and SQLite. SQLite is configured with WAL mode, foreign-key enforcement and a busy timeout. The repository already has functional CI coverage and a separate plan for SQLite profiling and maintenance. This plan adds controlled workload testing; it does not presume SQLite must be replaced.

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
- Require an explicit non-production base URL and fail closed if the target appears to be the production hostname.
- Seed disposable records and reset the test database between runs.
- Start at low concurrency and increase gradually; define a maximum request rate and duration.
- Avoid generating unbounded data or running destructive tests against shared environments.
- Measure p50, p95 and p99 latency, throughput, status/error rates, CPU, memory, database size and SQLite busy/locked errors.
- Separate cold-start effects from steady-state measurements.
- Test idempotency and transaction correctness for writes; do not blindly replay non-idempotent actions.
- Use unique test identities and poll fixtures so vote constraints are tested without corrupting real data.
- Keep test email delivery mocked or directed to a controlled sink.
- Correlate load-test results with request IDs and the observability introduced by the monitoring plan.
- Document the exact hardware, runtime, dataset size, configuration and concurrency so results are comparable.
- Do not use a single synthetic result to justify a database migration. Combine repeated tests with production observations.

## Tests and validation
- A safety test proves production URLs are rejected by the load-test runner.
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
