# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Website and admin panel for the student council (CȘE) of Colegiul Național Economic „Andrei Bârseanu”, Brașov. `frontend/` is Next.js 16 / React 19 / Tailwind 4; `backend/` is FastAPI / async SQLAlchemy / Alembic. UI copy and project docs are in Romanian, with diacritics.

## Working rules

At the start of every session, read these rules, then follow them for the whole session.

### Planning

- In plan mode, keep discussing what the user wants to implement. Present the plan (including through `ExitPlanMode`) only when the user asks for it.

- `docs/` holds only plans still to be implemented. Documentation of existing features goes in `reference/`.

### Models

- Plan with Opus 5.6.
- Implement (including in auto mode) with the Sonnet model that best fits the request.
- `/model opusplan` switches between the two automatically. If the session's model does not match these rules, tell the user.

### Tests

- After implementing a feature, create tests for it without being asked, both for local runs and for GitHub Actions.
- Check that each new test actually runs: `scripts/check.py` groups select tests by file, `-k` or exact title, and `python scripts/check.py coverage` verifies it (see Commands).
- Run the new tests locally before committing.

### Git

- Create a new branch for every new feature before implementing it; never implement a feature directly on `main`.
- Commit every added feature automatically, together with its tests, without being asked.
- The user is the only author of every commit, PR and push. Never add Claude as author or co-author (no `Co-Authored-By` trailer), and no Claude attribution in commit messages or pull request descriptions.

## Commands

Backend (run from `backend/`; settings read `.env` and the default SQLite path relative to the working directory):

```bash
uv sync --no-install-project --locked --group dev
uv run python run.py            # applies migrations, then serves :8000 (/docs outside production)
uv run pytest -q
uv run pytest -q app/tests/test_health.py::test_feedback_submission
uv run alembic revision --autogenerate -m "message"
uv run python -m app.core.database_backup backup   # also: verify, restore, drill
uv run python -m app.core.database_maintenance check  # also: status, checkpoint
uv run python -m app.core.users list             # also: create-admin, reset-password, list-bans, unban, import-env
```

`ENVIRONMENT` defaults to `production`. Unless `backend/.env` sets `ENVIRONMENT=development`, the server, Alembic and backup commands refuse to start without `AUTH_SECRET_KEY` and HTTPS-only `CORS_ORIGINS` (`app/core/config.py`). Tests set `ENVIRONMENT=test` in `conftest.py`.

The README's pip/venv route uses `requirements.txt`, so dependency changes must go in `pyproject.toml`, `uv.lock` and `requirements.txt`. `backend/main.py` starts the server without applying migrations; use `run.py`.

Frontend (run from `frontend/`):

```bash
npm ci
npm run dev                     # :3000
npm run lint
npm run build
npm run start                   # production, 0.0.0.0:3005; a firewall must admit only the proxy
npx playwright install chromium
npm run test:e2e                # serves the existing build on :3010 (or E2E_PORT) with stub APIs, so run `npm run build` first (the `delivery:` tests need the build `check.py` makes, with `BACKEND_URL` set to the stub on :3011)
npx playwright test -g "mobile menu"
```

Load tests (from `backend/`; `reference/load-testing.md`): `uv run python -m loadtest --profile mixed` (`--frontend` after `npm run build`). The runner starts its own API with a temporary database and fake mail server and takes no target address; keep it that way. The `load-smoke` group runs the short profile.

`scripts/check.py` (from the repository root) runs every check the way CI does, and `.githooks/pre-push` runs it before each push (`npm ci` or `npm install` turns the hook on). Its groups are the only place that says which tests run where: backend groups select by file or `-k poll`, browser groups by exact title. `ci.yml` only calls the groups, on Python 3.11 and Node 24 (`frontend/.nvmrc`), with no backend running, so the build must not need the API and e2e tests stub `**/api/v1/**` with `page.route`. `check.py` bakes the stub's address into the `/api/v1` rewrite, so rebuild before serving that build. `page.route` cannot reach server-side fetches, so `playwright.config.ts` starts three stubs. The main server uses `frontend/e2e/stub-backend.mjs` (:3011): detail pages by slug, and 503 for lists, so the browser loads those. A second `next start` uses `e2e/support/stub-public-data.mjs`, which serves the lists (`e2e/server-rendering.spec.ts`). A third pair serves the caching tests. `E2E_PORT` and `E2E_STUB_PORT` move the ports when another checkout holds them. The `coverage` group fails when a test is in no group or in several, when a listed title no longer exists, or when `ci.yml` misses a group. A new group goes in both `check.py` and `ci.yml`, and into the `needs` of "All checks passed" if it gets its own job.

## When a check fails

Whether it fails locally or on GitHub: find the cause, fix it and rerun until everything passes. Never skip the hook (`--no-verify`), and never delete, skip or weaken a test to get a pass. After a push, watch the GitHub run (`gh run watch`) until it finishes.

SQLite is the only supported database; `config.py` rejects any other `DATABASE_URL`.

A limit or uniqueness check must hold for simultaneous requests: flush first (that takes SQLite's write lock), then count, and turn `IntegrityError` into 409 (`check_role_limit`, `_flush` in `endpoints/posts.py`). New such writes get a case in `loadtest/rules.py`.

## Architecture

### Request flow

The browser only calls same-origin `/api/v1/*`, which `next.config.ts` rewrites to `BACKEND_URL` (set it at both build time and runtime). There are three separate data paths in the frontend:

- `src/lib/api.ts` and `src/lib/admin-api.ts`: client-side fetches with relative URLs. `api.ts` holds the shared TypeScript types and the requests a visitor may make; sign-in and staff requests go in `admin-api.ts`, which only the pages under `/admin` import, so public pages never download them (`reference/javascript-delivery.md`, `e2e/javascript-delivery.spec.ts`). The types are hand-written mirrors of `backend/app/schemas/`, so change both together. Public list, feed and item getters return `null` on failure; admin calls throw an `ApiError` carrying the API's `detail` and the status; the panel listens (`onAuthError`) to leave on 401 and re-check the session on 403.
- `src/lib/server/public.ts` + `src/components/server/public-content.tsx`: public lists, the team presentation and member profiles are fetched on the server (after `connection()`, anonymously, 3 s timeout, cached under a tag) and passed to the client component as `initialData`, each inside its own Suspense boundary. On `null` the component loads in the browser as before. Paths shared by both sides are in `src/lib/public-paths.ts`. Forward no cookie here, and keep per-visitor data (polls: `has_voted` depends on the IP) client-side.
- the other `src/lib/server/*` files and `app/sitemap.ts`: server-side fetches straight to `BACKEND_URL`, used for article and event detail pages (metadata, 404s) and the sitemap.

Other public pages are thin `page.tsx` files that render these server wrappers or client components from `src/components/`. The admin panel is `admin-dashboard.tsx` (session, menu, notifications) plus one `admin-*.tsx` component per section. `cacheComponents` is enabled, so request-time data needs a Suspense boundary or `loading.tsx`.

`frontend/AGENTS.md` applies: this Next.js version differs from older ones, so read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.

### Sharing and link previews

Detail pages build their Open Graph tags with `lib/share-metadata.ts` (HTTPS cover, otherwise the official logo) and pass the canonical address to `ShareActions`. `SITE_URL` exists only on the server, so client components receive public addresses as props. Event QR codes are generated in the browser (`lib/qr-card.ts`) and hold only that address.

### Loading data

- Public news, results, events and documents, the homepage and the sitemap read the `/feed` endpoints (`{items, next_cursor}`), never the full lists, which are for the admin panel. Feeds are public-only for everyone, send summaries instead of article and event bodies, and paginate by cursor (`app/core/pagination.py`). Archives load them with `useFeed` (`src/lib/use-feed.ts`) and `components/load-more.tsx`. Search runs on the server (`app/core/search_text.py`, which must normalise like `src/lib/search.ts`). The server renders each feed's first page; `useFeed` takes it as `initialPage`. Feed addresses come from `publicPath` (`src/lib/public-paths.ts`) so server and browser ask for the same.
- Client components load with `useResource` (`src/lib/use-resource.ts`), which keeps old data during refreshes, keeps the same object when the answer is unchanged, and treats a `null` result as a failure. Server data passed as its `initialData` replaces the first request only. Show a layout from `components/skeleton.tsx` while loading and `LoadError` with a retry on failure; never an empty-list message before the data has arrived.
- Background polling is `useResource`'s interval argument, with the values in `lib/polling.ts`. It counts from the end of the previous request, never overlaps one, backs off while requests fail and pauses in hidden tabs. Staff GET requests are given up after 30 s; changes are never aborted.
- Public dates render on the server and again in the browser, and the API sends them without a time zone (Romanian wall-clock time). Format and compare them with `src/lib/dates.ts`, never with local-time `Date` methods.
- The admin panel shows one section at a time, chosen by the URL hash. Each section is a `next/dynamic` chunk that loads its own data; visited sections stay hidden in `<Activity>`, so typed text survives and polling stops. A new section is added to `loaders` and `sections` in `admin-dashboard.tsx`. Links to `/admin#…` must be plain `<a>`, because `<Link>` does not fire `hashchange`.
- Repeated cards, admin sections and the article and document forms are memoised, and time-dependent UI subscribes through `useClock` (`src/lib/use-clock.ts`). Keep their props stable (`useCallback`, no inline objects or arrays); `e2e/render-efficiency.spec.ts` checks it. See `reference/react-rendering.md`.

### Asset delivery

`reference/asset-delivery.md` says which layer owns each header. `lib/delivery-headers.ts` overrides Next.js' `s-maxage` on prerendered pages (add a new one to `PRERENDERED_PAGES`) and gives `public/` pictures a day. `scripts/delivery_check.py` checks a running site; the smoke check and `e2e/asset-delivery.spec.ts` run it.

### Public caching

`reference/public-caching.md` holds the policy. The API sends `no-store` except for the public GETs listed in `app/core/cache_policy.py`, asked without a session (`private, max-age=60`). All server fetches (detail pages, the lists in `lib/server/public.ts`, the sitemap) use `use cache` with the tags in `lib/cache-tags.ts`; wrap a new admin change to tagged content in `publicChange` (`lib/admin-api.ts`), which calls the staff-only `/revalidare` after success. `e2e/public-caching.spec.ts` has its own stub and server (`e2e/support/stub-cache-data.mjs`, ports 3015 and 3016), because it changes the answers.

### Public search

`/cautare?q=` calls `GET /api/v1/search` (`endpoints/search.py`), which returns only what an anonymous visitor may read, whoever asks. A new public content type is added there as one more source, with its visibility rule, and to `SearchType` on both sides. Matching and ranking are the SQL function `search_rank` (`core/search_text.py`, registered in `core/db.py`), which ignores diacritics like `normalizeSearchText` and reads at most the 500 newest public rows of a source; there is no FTS index. Queries are not stored, and `main.py` drops them from the access log. Each public page header has a `SearchLink`.

### Accounts and permissions

Accounts are rows in `users`, hashed with Argon2id (`app/core/passwords.py`). Each has one role from the `roles` table: admin, president, vice_president, secretary or user. `user` is not staff (`STAFF_ROLES` in `app/models/user.py`): it can only sign in and change its password. `roles.max_active` limits active holders (1 president, 3 vice-presidents, 1 secretary). The admin manages them in the panel (`endpoints/users.py`) or with `python -m app.core.users`; shared rules are in `app/core/accounts.py`. Accounts are deactivated, never deleted. ID 1 is always an active admin (API and database check). Creating an account, resetting a password, removing passkeys and changing who can sign in (`ACCESS_FIELDS` in `endpoints/users.py`) need `admin_reauthenticated`; a new endpoint of that kind does too.

`users.code` (`user_1`, `user_2`, …) is generated from the ID; the username and first/last name are separate. The `user_roles` view lists users with their roles. A migration that rebuilds `users` must drop and recreate that view and keep the generated column and the check on ID 1.

- Sessions are HMAC-signed HTTP-only cookies carrying only a session id; the `auth_sessions` row and the user are checked on every request.
- Passkeys (`core/passkeys.py`, library `webauthn`) are an optional second way in; every account keeps its password. Both ways start sessions through `core/sessions.py`. Changing passkeys or revoking all other sessions needs a confirmation from the last 10 minutes (`endpoints/security.py`). Failed passkeys have their own IP delay and never count towards the browser ban. `core/security.py` holds the shared security events (kept 180 days), owner alerts and password check, used by 2FA too.
- Forgot password (`core/password_reset.py`): single-use links valid 30 minutes, stored only as HMACs, sent at once and never queued. `cancel_reset_links` runs on every password, address or access change. A reset does not lift a browser ban.
- `get_current_user` rejects accounts with `must_change_password`. Only `/auth/me` and `/auth/password` use `get_authenticated_user`.
- A BEx account links to its profile by `users.member_id`; a linked profile cannot be deleted, and deactivating it blocks the account.
- `require_roles(...)` guards protected endpoints and also checks the `Origin` header against `CORS_ORIGINS`. Permissions are enforced in the API; the dashboard only mirrors them.
- Endpoints serving both the public and staff use `get_optional_current_user` and filter out unpublished content for everyone else.

### Two-factor sign-in

- Optional, per account (`app/core/two_factor.py`, endpoints in `endpoints/two_factor.py` and `endpoints/auth.py`); see `reference/two-factor-authentication.md`. Needs `TWO_FACTOR_ENCRYPTION_KEY`; without it enrolled accounts fail closed.
- With it on, `/auth/login` creates no session, only a single-use challenge bound to the browser. A passkey sign-in already verifies the user, so it asks for no second step. Any new way of signing in must decide how it treats the second factor.
- Sensitive changes need `recently_confirmed`; with 2FA on, confirming with the password also needs a second factor. Record them with `record_event` and never log codes or secrets. E-mail codes are sent directly, never queued.
- `cancel_reset_links` also ends unfinished two-factor steps.

### Login protection and request limits

- Browser ban: five failures within 15 minutes permanently ban the profile identified by the signed `cse_browser_id` cookie. Middleware in `app/main.py` then returns 403 for all of `/api/v1/*` except health and uploaded files (`/api/v1/media/files/`, which are cacheable and set no cookie). Admins unban in the panel or by command line.
- IP delay (`app/core/login_delay.py`): from the fifth failure, 30 s doubling to 15 min, answered with 429. An attempt is counted before the password is checked and given back on success. A browser that recently signed in to that account skips it.
- Account delay: the same rule from the 20th failure, keyed by the typed username (existing or not), so guesses spread over many addresses are slowed too. Known browsers skip it, and passkeys are unaffected.
- New passwords are also checked by `password_weakness` (`core/passwords.py`: common words, digits only, the username); call it wherever a password is set.
- The frontend detects a ban by matching the start of the Romanian error text (`admin-login-form.tsx`), so change that text in `main.py`, `endpoints/auth.py` and the form together. The notice page is still named `/ip-blocat`.
- `core/body_limit.py` refuses bodies over 1 MB (10 MB for `POST /api/v1/media`, 1 kB for Web Vitals), counting the received bytes as well as `Content-Length`. CORS allows only the listed methods and headers.

### Monitoring

`reference/monitoring.md` has the policy and runbook. Every request gets an `X-Request-ID` and one log line (route template, never the path or query); background jobs wrap each run in `job_context`. `core/monitoring.py` adds latency, query time and Web Vitals into daily histogram counts (`metric_buckets`, 30 days), shows them in the admin section „Monitorizare” and alerts admins. Never add visitor data or free text as a metric name or label. `POST /api/v1/vitals` is anonymous and skips the ban middleware; its closed lists are in `schemas/monitoring.py` and `lib/vitals.ts`, and `/confidentialitate` says what is sent. JavaScript size budgets are in `frontend/e2e/support/performance-budgets.json`; raise one only for an intended change (`UPDATE_BUDGETS=1`).

### Domain conventions

- Event times are Romanian wall-clock times without a zone, as the admin panel sends them; compare them with `romanian_now()` (`app/core/timezones.py`), not UTC. An event without an end time counts as current until its day is over (the events feed and `lib/events.ts`).
- `Post.post_type` splits one table into two sections: `news` at `/noutati` and `impact` at `/rezultate`.
- Posts have a `category` and `tags` from closed lists (`schemas/post.py`, labels in `frontend/src/lib/posts.ts`). At most 2 published, unexpired posts per section are pinned. From `expires_at` (UTC) a post is no longer pinned or returned with `active=true` (homepage), but stays in the archive. The posts feed orders pinned first inside its cursor key, filters by `category` and `tag` on the server and returns the section's `categories` and `tags` as the filter choices. There is no scheduled publication.
- Ideas and complaints share the `feedback` table. A complaint is `category == "sesizare"`; it requires a name plus an email or phone, and raises an `important` notification.
- The contact form (`/contact`, `endpoints/contact.py`, `reference/contact-page.md`) is not feedback: the message is e-mailed to `CONTACT_EMAIL` through the same queue and then deleted (after 30 days if it cannot be sent), and the admin, president, secretary and vice-presidents with `users.receives_contact` get a panel notification without its content and without a personal e-mail.
- Creating content awaits `add_staff_notifications()` before the commit: one notification per active staff user (with `details`), plus a row in `email_deliveries` for each with an address. A worker started in the API lifespan (`core/email_queue.py`) builds and sends the e-mails, retries after 1 min, 5 min, 30 min, 2 h and 12 h, then marks them failed and alerts admins (that alert is never e-mailed). Requests never call SMTP. Notifications made from feedback carry `feedback_id`, so deleting the message deletes them. Complaint e-mails contain the full message and contact details by decision of the owner; do not put them in subjects or logs.
- Ideas, complaints and contact messages together (`core/message_limits.py`) are limited to 5 per browser per Romanian calendar day (`feedback_daily_limits`, keyed by an HMAC of the `cse_browser_id` value, deleted after the day), because a school shares one IP. A browser without the cookie counts as new, so the limit of 5 per 15 minutes per IP stays as the backstop.
- E-mails caused by public messages are capped at 30 an hour for the whole site, so many senders cannot flood staff or use up the mail account (`MAX_PUBLIC_EMAILS_PER_HOUR`). The cap never refuses a message: ideas and complaints then get panel notifications only, and contact messages are sent later, spaced out. A new public write that sends e-mail goes through it (`reserve_staff_emails`, `contact_send_time`).
- Poll votes (one per IP) and feedback limits store an HMAC of the client IP, login delays an HMAC of the client IP, and browser bans an HMAC of the browser identifier, keyed with `AUTH_SECRET_KEY`. Raw values are never stored. Every address-based limit and vote counts an IPv6 /64 as one address (`limit_bytes` in `core/client_ip.py`).
- Content stores media and documents as URLs: external links, or `/api/v1/media/files/…` for uploads (`reference/media-storage.md`). New or changed media links must be HTTPS or an upload (`schemas/media.py`); response schemas stay lenient for older rows, so edit forms send a URL only when it changed (`changedUrl`). Approved external image sources are listed in `src/lib/image-sources.ts`, read by `next.config.ts` and by `ContentImage`; show content pictures with that component, so uploads use their own sizes and other hosts load directly instead of failing in the optimizer.
- Uploads are files in `MEDIA_DIR` plus a `media_assets` row. A file is public only while published content references it, so a new place that stores a media URL must be added to `_REFERENCES` and checked with `check_media_reference` (`app/core/media.py`). Database backups carry the files (`cse_cneab_*.media`).

### Database changes

The API checks integrity, WAL, size and backup age (`core/database_maintenance.py`); `core/db_monitoring.py` logs long write transactions. Slow queries and lock errors belong to `core/monitoring.py` (`reference/monitoring.md`), so do not count them twice. Keep `hide_parameters=True` on the engine. A lock timeout answers 503 and is never retried. `reference/database.md` holds the measured limits, thresholds and restore steps. Add an index only with `EXPLAIN QUERY PLAN` evidence.

New models must be imported in `app/models/__init__.py` for Alembic to see them. `test_migrations.py` applies every migration to a fresh SQLite database and runs `alembic check`, so any difference between models and migrations fails the tests. Some migrations also seed or correct data (BEx members, team presentation). Foreign keys are enforced by the app engine only (`core/db.py`); keep them off in Alembic, where table rebuilds would otherwise cascade deletes.

Tests run against a temporary migrated SQLite database created in `conftest.py`, and settings ignore `.env` when `ENVIRONMENT=test`. Despite its name, `test_health.py` holds most of the API tests and the `login_client` fixture; authentication, bans and role permissions have their own `test_*_regression.py` files, and account management is in `test_accounts.py`. Use the `seed_accounts` fixture to create users.

### Styling and PWA

Colours are CSS variables in `globals.css` exposed as Tailwind tokens (`bg-bg-page`, `text-text-primary`, `brand-navy`, and so on); use these instead of raw colours. The site is deliberately locked to light mode and a fixed palette; e2e tests verify both, so changing brand colours means updating them. `theme-selector.tsx` is left over and unused.

Montserrat (`app/layout.tsx`) is the only web font, and monospace text uses the system font. Only weights 600 and 700 are declared, so 400 and 500 text renders at 600 and nothing may ask for more than 700 without adding the weight; `e2e/fonts.spec.ts` checks the families, weights and downloads.

Only signed-in staff can install the PWA: `src/app/pwa/manifest/route.ts` returns 404 to everyone else, and `pwa-install-prompt.tsx` registers the service worker only for them.

The service worker (`public/sw.js`) caches only `offline.html`. Keep it that way: pages, forms and API responses must not be stored.

## Constraints from the docs

- Retention, approved by the owner: closed ideas and complaints (resolved, archived, rejected) are deleted 365 days after closing (`core/feedback_retention.py`), open ones never; backups, external copies included, are kept 30 days; the admin handles deletion requests. Do not change these periods without the owner's approval.
- The forms and `/confidentialitate` state who receives messages and how they are kept. When that behaviour changes, update the page and `privacy-notice.tsx` together.
- Media: do not add placeholder portraits of team members without confirmation. Uploads stay on local disk (`reference/media-storage.md`); another storage provider needs the owner's approval.
- Deployment (reverse proxy, TLS, process manager) is handled on the host, not in this repo. After a deploy, run `bash scripts/deployment-smoke-check.sh https://cse-cneab.adv.ro`.
