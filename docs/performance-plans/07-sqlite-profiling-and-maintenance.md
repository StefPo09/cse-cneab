# Plan 07 — SQLite query profiling, concurrency and maintenance

## Goal
Improve database performance and operational reliability using evidence from real query patterns, while retaining SQLite unless measurements demonstrate that it is no longer suitable.

## Repository findings
The backend uses SQLAlchemy async with SQLite. The application connection setup enables WAL mode, foreign-key enforcement and a 5-second busy timeout. Several models already define indexes, and the email-delivery table has a composite index for due work. These existing protections should be preserved and evaluated rather than duplicated.

## Scope
1. Measure slow database operations and identify expensive query patterns.
2. Review query plans for frequent list, lookup and dashboard queries.
3. Add composite indexes only when supported by query-plan evidence.
4. Test realistic concurrent read/write workloads.
5. Monitor WAL growth, database size and lock/busy errors.
6. Add safe periodic integrity checks and verify the existing backup/restore process.
7. Document thresholds that would justify reconsidering the database architecture.

## Implementation guidance

### Query profiling and indexes
- Use SQLite `EXPLAIN QUERY PLAN` for representative queries.
- Profile posts, events, documents, notifications, users, sessions and email delivery queries.
- Check whether current indexes cover filter + sort combinations.
- Add composite indexes only when they materially reduce scans or sorting.
- Consider write overhead and storage cost before adding each index.
- Add migrations and tests for every schema change.
- Avoid logging passwords, tokens, email contents or personal feedback while profiling.

### Concurrency
- Exercise simultaneous administrator edits, student voting, notification creation and email worker activity.
- Record SQLITE_BUSY/locked errors, transaction duration and retry behavior.
- Keep write transactions short and avoid holding a database transaction open while sending email or doing network I/O.
- Preserve WAL, foreign keys and busy timeout settings.
- Do not add broad automatic retries around non-idempotent operations.

### Maintenance and backups
- Monitor WAL file size and checkpoint behavior; use documented, safe checkpoint operations.
- Add a periodic SQLite integrity check with a clear alert path.
- Verify backups by restoring to a temporary database and checking schema/data integrity.
- Ensure backup files are stored outside the public web root and protected with appropriate filesystem permissions.
- Keep retention bounded and document recovery-point and recovery-time objectives.
- Do not run destructive maintenance against the live database without a verified backup and an explicit operational procedure.

### Architecture decision
- Keep SQLite while observed traffic and write concurrency remain within tested limits.
- Define evidence-based thresholds for persistent lock contention, unacceptable write latency, database size or operational constraints.
- Only then prepare a separate migration assessment; do not migrate to PostgreSQL or introduce Redis as part of this plan.

## Tests
- Query-plan tests or documented profiling evidence support each new index.
- Migrations work on fresh and existing databases.
- Concurrent workload tests complete without data loss or duplicate actions.
- Busy/locked conditions are observable and handled safely.
- Backup restore tests verify a usable database.
- Integrity-check failures generate an actionable operational alert.
- Existing authentication, voting, email queue and role-permission tests pass.

## Acceptance criteria
- Measured slow queries improve without unacceptable write regressions.
- SQLite concurrency behavior is documented under a representative workload.
- Backup restoration and integrity verification are repeatable.
- No secrets or personal content are written to performance logs.
- SQLite remains the default unless measured evidence supports a separate architecture decision.

## Out of scope
- Automatic production database migration.
- Adding Redis.
- Replacing SQLite preemptively.
- Destructive compaction or maintenance without an approved runbook.
