# Plan 08 — Production monitoring and performance budgets

## Goal
Make performance and reliability measurable in production and prevent future changes from silently degrading the public website or admin platform.

## Repository findings
The repository includes frontend Web Vitals instrumentation in `frontend/src/components/web-vitals.tsx`, but it currently reports metrics to the browser console only in development. The backend exposes a health endpoint and has logging around background email delivery. CI already runs frontend and backend checks, so performance checks should extend the existing pipeline rather than replace it.

## Scope
1. Design privacy-conscious production collection for Core Web Vitals.
2. Measure API latency and error rates.
3. Measure important backend operations and database query duration.
4. Monitor email queue backlog, retries and failed deliveries.
5. Add structured logs and request correlation identifiers.
6. Establish performance budgets for the frontend bundle and key user journeys.
7. Add non-flaky CI checks and trend reporting.

## Implementation guidance

### Frontend metrics
- Capture LCP, INP and CLS in production using the existing Web Vitals integration as the starting point.
- Include page category, release/version and coarse device/network context only where justified.
- Do not collect form contents, account names, email addresses, tokens, full URLs containing sensitive parameters or other personal data.
- Use a privacy-conscious endpoint or established monitoring provider only after evaluating data handling, retention and cost.
- Sample high-volume events if needed, but preserve error and poor-performance visibility.
- Report distributions such as p75 rather than relying only on averages.

### Backend observability
- Record request duration, status class and route template.
- Add a request ID and propagate it through application logs and background task logs where appropriate.
- Record database operation duration for selected high-value queries without logging SQL parameters containing user data.
- Track email queue pending count, oldest pending age, retries and failed deliveries.
- Track database lock/busy errors and health status.
- Keep health checks lightweight and do not expose internal diagnostics publicly.
- Ensure logs rotate and have documented retention limits.

### Performance budgets and CI
- Capture a reproducible production build baseline before setting thresholds.
- Track initial JavaScript bundle size and key route chunk sizes.
- Add a bundle-size budget with a small, documented allowance for expected changes.
- Run a limited set of repeatable performance smoke tests on representative public pages and admin entry points.
- Prefer trend comparisons and generous thresholds over brittle exact timing assertions on shared CI runners.
- Keep functional tests authoritative; performance checks must not silently skip or mask them.
- Report regressions with enough context to identify the changed route or bundle.

### Operational response
- Define thresholds for alerting and who should receive operational notifications.
- Avoid alert fatigue by grouping repeated failures and applying cooldowns.
- Document how to investigate a slow page, slow endpoint, email backlog or database lock.
- Do not make automated infrastructure changes based solely on a single noisy metric.

## Tests
- Web Vitals collection works in production configuration and does not run only in development.
- Telemetry contains no secrets or unnecessary personal data.
- Request IDs appear consistently in relevant logs.
- API latency and error metrics are recorded without exposing internal endpoints.
- Email queue metrics reflect pending and failed work accurately.
- CI reports bundle budget regressions clearly.
- Performance smoke tests are repeatable and do not introduce flaky merge blockers.
- Monitoring failure does not break normal page rendering or API requests.

## Acceptance criteria
- Production performance can be evaluated from real measurements.
- Operators can correlate a user-visible issue with relevant request logs.
- Email queue and database health issues are visible before they become prolonged outages.
- CI detects significant bundle growth and performance regressions.
- Monitoring is privacy-conscious, bounded in cost and documented.

## Out of scope
- Building a custom analytics platform.
- Recording personally identifiable user behavior unnecessarily.
- Introducing a large observability stack without an operational need.
- Treating synthetic CI timings as a substitute for real-user measurements.

## Decisions taken at implementation (2026-12)
- No external provider: daily histogram counts in SQLite, kept 30 days, so no visitor data leaves the server.
- Operational view: an administrator section in the panel; alerts as admin notifications with a 6 hour cooldown.
- Logs: JSON in production, optional daily rotating file kept 14 days; Uvicorn's access log is off in production (it holds addresses and query strings).
- No network context and no sampling: not needed at this traffic; a per-minute cap protects the collector.
- Budgets: gzip size of the JavaScript each page asks for, baseline plus 10%, in the existing Playwright run.
- Feature documentation belongs in `reference/monitoring.md`; `docs/` holds plans only.
