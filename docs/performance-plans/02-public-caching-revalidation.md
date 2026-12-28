# Plan 02 — Public content caching and revalidation

## Goal
Reduce repeated requests for unchanged public content while ensuring that newly published or edited information becomes visible promptly.

## Repository findings
The shared public fetch helper in `frontend/src/lib/api.ts` currently defaults to `cache: "no-store"`. Public helpers use it for posts, events, team members, documents and polls. Authenticated admin requests must remain isolated from any public cache policy.

## Scope
1. Define a documented cache policy for each public resource.
2. Cache only data that is genuinely public.
3. Add bounded time-based revalidation and, where practical, tag-based invalidation after content changes.
4. Ensure publish, unpublish, edit and delete operations invalidate the affected public data.
5. Keep login, account, session, feedback submissions, votes and admin responses uncached unless a specific safe design is documented.

## Suggested policy
- Published news and results: short revalidation window plus invalidation after publication changes.
- Public event listings and event details: short revalidation window plus invalidation after event changes.
- Active public team profiles: short revalidation window plus invalidation after profile changes.
- Public documents: short revalidation window plus invalidation after document visibility or metadata changes.
- Public polls: use a conservative policy; voting state and results must not be served stale in a way that misleads users. Consider keeping vote submission and any user-specific vote response uncached.
- Homepage summaries: use the same source tags as the underlying public content.

Exact durations must be chosen from freshness requirements and measured traffic, not copied blindly.

## Implementation guidance
- Prefer Next.js-supported cache/revalidation mechanisms compatible with the project's installed Next.js version.
- Use stable, resource-specific cache tags.
- Trigger invalidation only after the backend confirms a successful mutation.
- If the backend and frontend are deployed separately, document how the frontend securely receives or performs invalidation. Do not expose a public invalidation endpoint.
- Avoid caching responses containing cookies, authorization headers, personal information or user-specific state.
- Do not cache failed responses as successful empty content.
- Document behavior when invalidation fails; bounded TTL must still prevent indefinite staleness.
- Add tests proving admin/authenticated fetches remain `no-store`.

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
