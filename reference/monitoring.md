# Monitoring and performance budgets

Small on purpose: the site measures itself in its own SQLite database. There is no
external provider, so no visitor data leaves the server and there is no extra cost.

## What is measured

| What | Where it comes from | Kept as |
| --- | --- | --- |
| LCP, INP, CLS | the visitor's browser, `POST /api/v1/vitals` | daily counts per range, page kind, device |
| API latency and status class | every API request except health checks and vitals | daily counts per range and route template |
| Database query time | queries made while answering a request | daily counts per range and route |
| Database locks, e-mail retries and failures | the engine and the e-mail worker | daily counts |
| E-mail queue | read from `email_deliveries` when asked | not stored |

The table is `metric_buckets`. A row says "on this day, this many measurements fell
in this range". A measurement counts for the kind of page it happened on, not the
one the visitor came in on. Where the browser detects moves inside the site
(current Chrome and Edge), each page reports its own LCP, INP and CLS, so LCP also
includes these quick in-site moves. Elsewhere there is one set per visit: LCP is
the load, and INP and CLS go to the page on screen when they happened. Nothing about a single visit is stored, so p75 and p95 are the upper
bound of a range ("≤ 2500 ms"). Rows are deleted after 30 days. Counts are written
once a minute and at shutdown; up to a minute is lost if the process is killed.

`APP_RELEASE` (for example the commit hash) tags new measurements, so the daily
table shows whether a deploy changed anything.

### Privacy

A Web Vitals report holds the metric, its value, a page kind from a closed list and
`mobile`/`desktop`. No address, account, cookie, IP address or user agent is read or
stored. Reports are sent only by production builds and not by automated browsers, at most 600 a minute are counted,
and `/confidentialitate` says what is sent: change both together.

## Where to look

- Admin panel → **Monitorizare** (administrator only): active problems, e-mail queue,
  Web Vitals, routes and the daily trend for the last 7 days.
- `GET /api/v1/monitoring?days=30`, with an administrator session, for up to 30 days.
- `/api/v1/health/live` and `/api/v1/health/ready` for uptime checks. They say
  nothing about the internals.

## Logs

Production writes one JSON object per line to stderr (plain text in development).
Set `LOG_FILE=./logs/api.log` to also write a file that rotates at midnight UTC;
`LOG_RETENTION_DAYS` (default 14) files are kept. Without `LOG_FILE`, rotation and
retention are the process manager's job.

Each request is one line with `request_id`, method, route template, status and
duration. The reply carries the same ID in `X-Request-ID`; an ID of 8–64 letters,
digits or dashes sent by the reverse proxy is kept. An unexpected error answers
"Cod pentru asistență: …" with that ID. Background jobs use IDs such as
`email-queue-1a2b3c4d`. Uvicorn's access log is off in production because it holds
addresses and query strings.

## Alerts

Checked once a minute. Every administrator gets one notification per problem, not
repeated while unread or within 6 hours.

| Problem | When | E-mail too |
| --- | --- | --- |
| Server errors | at least 5 and at least 5% of requests in 15 minutes | yes |
| Database locked | at least 5 times in 15 minutes | yes |
| E-mail queue | an e-mail 15 minutes past its time, or 200 pending | no (it could not leave) |

A message the queue gives up on raises its own alert (`core/email_queue.py`).
Slowness does not alert: one noisy number is no reason to act. If the process or the
server is down, nothing here can tell; use an outside uptime check on
`/api/v1/health/ready`.

## Investigating

**A user reports an error.** Ask for the code and the time, then search the log for
that `request_id`. The line with `exception` has the traceback.

**A slow page.** In Monitorizare, find the page kind and device under Web Vitals and
compare days and versions. LCP points to images or server data, INP to JavaScript,
CLS to content that moves. Then look for slow routes the page calls.

**A slow endpoint.** Compare the route's p95 with its query p95. If the queries are
slow, search the log for `Slow query` (statements over 500 ms, without values).
Otherwise the time is spent in the application or waiting on something else.

**E-mail backlog.** Admin → E-mailuri shows the reason per message. Check the SMTP
settings, then search the log for `email-queue`. If nothing is logged for it, restart
the backend.

**Database locked.** SQLite allows one writer and waits 5 seconds. Look for a long
write at the same time (backup, restore, an outside tool holding the file) and check
that only one backend process uses the database.

## Performance budgets in CI

The `monitoring` group (`python scripts/check.py monitoring`) measures the gzip size
of the JavaScript each key page's HTML asks for, and of all chunks together, against
`frontend/e2e/support/performance-budgets.json` plus 10%. The table is printed and
added to the GitHub job summary, so the trend is visible run by run. After an
intended increase, from `frontend/`:

```bash
npm run build
UPDATE_BUDGETS=1 npx playwright test -g "bundle budgets"
```

and commit the file with the reason. The same group loads a few pages and fails only
if one takes over 15 s or shifts more than 0.25; real speed comes from real visitors.
