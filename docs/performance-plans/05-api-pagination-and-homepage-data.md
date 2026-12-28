# Plan 05 — API pagination, list payloads and homepage data

## Goal
Reduce unnecessary API transfer and frontend processing as the number of announcements, events, documents and other public records grows.

## Repository findings (updated 28 December 2026)
- The list endpoints (`/posts`, `/events`, `/documents`) already bound `limit` (max 100) and accept `offset`, but return full records and have no unique ordering tie-breaker.
- Public archives request 100 records at once; the homepage requests 100 events to show at most 3.
- News and document search filter in the browser (diacritic-insensitive), so incremental loading requires server-side search.
- The events page needs upcoming events (soonest first), past events (newest first) and a month view.
- The admin panel relies on the full records returned by the existing list endpoints, so their shape must not change.
- Event times are sent by the admin panel without a zone and stored as Romanian wall-clock time.
- The homepage loads news and events independently (`e2e/dynamic-loading.spec.ts`), so one combined endpoint would be a regression.
- The sitemap stops at 100 posts and 100 events and downloads their full bodies.

## Decisions
1. Keep the existing list endpoints compatible; only add `id` as ordering tie-breaker.
2. Add public feed endpoints: `/posts/feed`, `/events/feed`, `/documents/feed`, returning `{items, next_cursor}`. They always apply public visibility, also for signed-in staff.
3. Keyset (cursor) pagination on (sort value, id). Default page size 12, maximum 100.
4. Summaries: posts send `summary` (excerpt, else the start of the content) instead of `content`; events send a shortened `summary` instead of `description`. Documents have no detail page, so they stay complete.
5. Search (`q`, max 100 characters) runs in SQLite through a normalization function matching `src/lib/search.ts`. The documents feed also returns all public categories.
6. Homepage: the same feeds with `limit=3` (news, and `when=upcoming` events). No separate summary endpoint.
7. "Upcoming" means `ends_at` (or `starts_at`) is not before the current Romanian time. Ordered by start, soonest first; past events newest first.
8. The calendar asks for one month (`month=YYYY-MM`).
9. The sitemap follows the cursors through all posts and events.

## Frontend behaviour
- "Încarcă mai multe" button with loading, error and retry states; no duplicate concurrent requests; a failed next page keeps the results already shown.
- As before, leaving an archive and returning starts again from its first page.
- Search is debounced and keeps the previous results while the new ones load.

## Tests
- First and later pages are deterministic and non-overlapping, including equal timestamps.
- Page size is bounded; invalid cursors are rejected.
- Newly published content causes no duplicate or skipped item.
- Unpublished and private records never appear.
- Homepage requests ask only for the displayed number of items.
- Feeds omit large bodies; detail responses stay complete.
- Search, filters and Load More work with Romanian diacritics.
- Existing API and browser tests pass.

## Out of scope
- Removing existing pagination or raising maximum page sizes.
- A search engine service or database indexes (see plan 07).
- Polls, team members and admin panel lists.
