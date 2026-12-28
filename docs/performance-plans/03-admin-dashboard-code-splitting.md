# Plan 03 — Admin dashboard code splitting

**Status: done.** Each admin section is a separate chunk, loaded when first opened. Opening `/admin` as an administrator went from 12 data requests to 1, and from 576 KB to 556 KB of uncompressed JavaScript.

## Goal
Reduce the JavaScript and component work required to open the admin dashboard by loading substantial administrative sections only when the administrator needs them.

## Repository findings
`frontend/src/components/admin-dashboard.tsx` imports multiple admin interfaces, including account management, browser bans and email management, alongside dashboard data loading. The dashboard also retrieves several resource collections. This makes the initial admin entry point a candidate for measured code splitting.

## Scope
1. Inspect the production bundle and identify the largest dashboard-related chunks.
2. Identify sections that are not needed for the initial dashboard view.
3. Dynamically load eligible sections when selected.
4. Keep the initial dashboard overview and authentication-critical UI available immediately.
5. Add accessible loading and failure states for deferred sections.

## Candidate sections
- Account management.
- Email delivery management.
- Browser-ban management.
- Content management for news, events, documents and polls.
- Feedback and complaints views.
- Other large sections confirmed by bundle analysis.

These are candidates, not an instruction to split every small component.

## Implementation guidance
- Use Next.js dynamic imports or React lazy loading in a way supported by the installed framework version.
- Avoid loading a section before the user selects it unless prefetching is justified by observed navigation patterns.
- Keep shared lightweight UI primitives in common chunks.
- Avoid importing browser-only code during server rendering.
- Preserve authorization checks on the backend; hiding a section in the UI is not access control.
- Preserve role-based navigation and ensure deferred modules do not briefly expose controls to unauthorized roles.
- Provide skeleton/loading feedback and an error boundary or retry path.
- Avoid layout shifts when a section loads.
- Do not introduce a large state-management or routing dependency solely for code splitting.

## Tests
- Production build succeeds and bundle analysis shows the expected split.
- Initial dashboard view does not download all deferred section chunks.
- Selecting each section loads and renders it correctly.
- Failed chunk loading presents a retryable error.
- Role restrictions remain enforced in the UI and backend.
- Account, email, ban and content workflows continue to function.
- Existing E2E and accessibility tests pass.

## Acceptance criteria
- Initial admin JavaScript is measurably smaller or the initial dashboard becomes measurably faster.
- Deferred sections load only when needed.
- No permissions, navigation or functionality regressions occur.
- Loading states are accessible and consistent with the existing design.

## Out of scope
- Redesigning the admin dashboard.
- Replacing the existing authentication architecture.
- Splitting tiny components without measurable bundle benefit.
