# Plan 02 — Public content caching and revalidation

## Goal
Reduce repeated requests for unchanged public content while ensuring that newly published or edited information becomes visible promptly.

## Repository findings
- Plan 01 is not implemented: public lists (news, results, events, team, documents, polls) are fetched by the browser through the `/api/v1` rewrite, with `cache: "no-store"`. A Next.js server cache cannot serve those requests.
- Only article pages, event pages and the sitemap fetch on the server, also with `no-store`. These requests send no cookies, so they always receive the public view.
- The same list URLs answer differently by cookie: staff receive drafts, and polls carry the vote state of the client IP. A rule keyed only on the URL is unsafe.
- `/echipa` reads the team presentation through the admin helper (`no-store`).
- `cacheComponents` is enabled, so the server cache is `use cache` with `cacheLife` and `cacheTag`. The build must keep working without a backend.

## Scope
1. Server side: cache post and event detail data and the sitemap data with `use cache`, tagged `posts`, `events`, `team-members`.
2. Invalidation: after the API confirms a create, edit or delete of a post, event or team member, the admin panel calls `POST /revalidare`, which expires that tag only for a signed-in staff session. No shared secret and no unauthenticated invalidation.
3. Browser side: the API marks public content `private, max-age=60` with `Vary: Cookie`, only for successful GETs without a session cookie. Every other `/api/v1` response is `no-store`. Never `public`, so the reverse proxy keeps no copy.
4. Document the policy in `docs/public-caching.md`.

## Policy
- Server cache: revalidate after 60 s, never served after 5 min.
- Browser cache: 60 s. It cannot be invalidated, so anonymous visitors see changes to lists within one minute; signed-in staff always read fresh data.
- Polls, vote submission, sessions, accounts, feedback, notifications, health: never cached.
- Homepage summaries use the same list responses as the archive pages.

## Implementation guidance
- Failed responses are thrown, not cached. A "not found" answer may be cached, under the same tag and lifetime.
- If invalidation fails (backend or proxy problem, changes made by command line or restore), the lifetimes above still apply.

## Tests
- Public GET requests use the intended cache/revalidation policy.
- Creating, editing, publishing, unpublishing and deleting content invalidate the correct resource.
- A failed mutation does not invalidate as though it succeeded.
- Authenticated admin data and session endpoints are never placed in a shared public cache.
- Poll vote submission and sensitive state remain fresh.
- Revalidation failure cannot expose private or unpublished data.

## Acceptance criteria
- Repeated public reads can reuse safe cached content.
- Content updates become visible within the documented freshness window.
- No authenticated or personal data is cached publicly.
- Cache policy and invalidation behavior are documented and covered by tests.

## Out of scope
- Redis or an external cache service.
- Caching every API endpoint indiscriminately.
- Permanent caching of content that administrators can edit.
