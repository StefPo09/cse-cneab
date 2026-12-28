# Plan 01 — Server-render public content

## Goal
Improve the initial experience of the public CȘE CNEAB website by rendering suitable public data on the server instead of waiting for client-side `useEffect()` requests after hydration.

## Repository findings
The current public data helpers in `frontend/src/lib/api.ts` use `fetch(..., { cache: "no-store" })`. Several public components fetch after mounting, including the news archive, team grid, event list, community feed, public documents and public polls. This creates a client-side loading phase for content that is mostly readable without interaction.

## Scope
1. Audit each public page and component that retrieves public content after mount.
2. Move initial read-only data retrieval into Next.js Server Components or server-side page functions where practical.
3. Pass the initial result into smaller Client Components only where interaction is required.
4. Keep voting, search input, filters, feedback forms and other browser interactions client-side.
5. Preserve existing API contracts unless a narrowly scoped endpoint change is required.
6. Retain meaningful loading, empty and error states for client-side follow-up requests.

## Implementation guidance
- Use the existing Next.js App Router conventions and avoid turning entire pages into Client Components.
- Keep server-only API access and secrets out of client bundles.
- Use an explicit trusted backend origin/configuration for server-to-server requests; do not assume a relative browser URL works during server rendering.
- Avoid duplicate requests where a Server Component and a nested Client Component currently fetch the same resource.
- Preserve Romanian metadata, accessible headings, links, status messages and existing visual design.
- Do not expose unpublished posts, private documents, staff-only data or admin API responses through public rendering.
- Handle backend unavailability without crashing the whole page.
- Keep public content cache policy separate from authenticated admin requests.

## Suggested rollout
1. Establish baseline loading measurements for the affected pages.
2. Convert one low-risk page (for example, the team listing) and validate it.
3. Convert news and events.
4. Convert remaining public content components based on measured benefit.
5. Remove obsolete client-side initial-fetch code after verifying there are no duplicate consumers.

## Tests
- Server-rendered public content appears in the initial HTML where expected.
- Published content appears; drafts and private records never appear.
- Backend failure produces a safe fallback/error state.
- Client interactions (poll voting, search, filters and forms) still work.
- No server-only configuration or credentials enter client bundles.
- No duplicate initial requests are introduced.
- Existing frontend lint, build, accessibility and E2E checks pass.

## Acceptance criteria
- Suitable public content is available without waiting for a client-side mount request.
- Interactive controls continue to work.
- Public/private visibility rules are unchanged.
- The affected pages show a measurable improvement or no regression in initial rendering and Web Vitals.
- The implementation remains incremental and avoids unnecessary state-management dependencies.

## Out of scope
- Rewriting the whole frontend.
- Changing the visual design.
- Caching authenticated data.
- Introducing a new data-fetching library without a demonstrated need.
