# Dynamic Loading Implementation Plan

## Objective

Improve the perceived and actual performance of the CȘE CNEAB public website and private management platform by loading code, data, and media only when they are needed. Implement this incrementally, preserve current behaviour, and measure results rather than assuming that every form of lazy loading is beneficial.

This is an implementation plan, not authorization to change production configuration or remove existing functionality.

## 1. Initial audit and baseline

Before changing code:

- Review the existing frontend framework, router, build configuration, API client, authentication flow, admin navigation, and current data-fetching patterns.
- Identify the largest JavaScript chunks, routes, components, images, and API responses.
- Record baseline build output and browser performance for representative public pages and authenticated admin screens.
- Measure initial route load, transferred JavaScript, largest contentful paint (LCP), interaction to next paint (INP), cumulative layout shift (CLS), and navigation-to-content time where practical.
- Identify components that are actually expensive or rarely used. Do not split tiny components without a measurable reason.
- Keep a list of existing routes and user-visible behaviours as regression coverage.

## 2. Route-level code splitting

- Load page-level route components asynchronously using the routing/framework-supported mechanism.
- Keep the public landing page and the initial login screen lightweight.
- Split less frequently visited public pages and admin sections into separate chunks.
- Ensure direct navigation, refreshes, and browser back/forward navigation continue to work.
- Provide a consistent loading fallback that does not cause large layout shifts.
- Handle chunk-load failures with a clear retry or refresh path; avoid endless retry loops.
- Do not lazy-load the minimum code required to establish authentication and route protection.

## 3. Component-level dynamic loading

Load substantial, infrequently used components only when the user opens the relevant feature. Candidates include:

- Admin account-management forms and dialogs.
- Poll creation/editing interfaces.
- Document-management tools and previews.
- Rich text editors, charts, and other large optional dependencies, if present.
- Modals or drawers that are not needed on initial page render.

Keep frequently used navigation, page headings, essential forms, and accessibility controls immediately available. Avoid nested loading chains that make common actions feel slower.

## 4. On-demand data fetching

- Fetch admin-section data when the user opens that section, rather than requesting every section's data at dashboard startup.
- Fetch only the fields and records required by the current view.
- Preserve server-side authorization; hiding a section in the frontend is not access control.
- Cancel or disregard obsolete requests when users navigate rapidly between sections.
- Prevent duplicate requests caused by repeated renders or clicks.
- Provide explicit refresh behaviour where users expect data to be current.
- Use pagination or incremental loading for long lists where appropriate.
- Keep critical dashboard summary data available without forcing every detailed dataset to load.

## 5. Caching and prefetching

- Reuse the project's existing data-fetching and caching approach where possible; do not introduce a second cache library without a clear need.
- Cache data according to its sensitivity and expected freshness.
- Invalidate or update cached data after create, edit, delete, role, account, or permission changes.
- Never expose private admin data through shared or public caches.
- Consider prefetching a likely next route or section on intent (for example, pointer hover, keyboard focus, or navigation) only when it is safe and does not create unnecessary requests.
- Avoid speculative prefetching of sensitive data or large resources.

## 6. Images and documents

- Use native lazy loading for below-the-fold images where appropriate.
- Supply image dimensions or aspect ratios to reserve layout space and reduce CLS.
- Use responsive image sizes and modern formats when supported by the existing asset pipeline.
- Prioritize genuinely above-the-fold hero imagery; do not lazy-load the primary visual if that harms LCP.
- Load document previews or embedded viewers only when opened.
- Show a useful placeholder while media loads and a clear fallback when it fails.
- Ensure meaningful alt text and keyboard-accessible controls.

## 7. Loading, empty, and error states

Every asynchronous section should distinguish between:

- Initial loading.
- Refreshing existing content.
- Successful content.
- Empty results.
- Recoverable request failure.
- Authentication expiry or authorization failure.

Use skeletons only when they match the final layout and improve perceived stability. For short requests, prefer a small inline loading indicator rather than flashing a large skeleton. Keep retry actions available for recoverable failures.

Do not display success messages, updated records, or completed actions until the server confirms success. Avoid replacing useful existing content with a blank screen during background refreshes.

## 8. Authentication and security requirements

- Preserve the existing authentication/session model, server-side authorization, browser-ban behaviour, and role permissions.
- Apply the same authorization checks to dynamically loaded API requests as to existing requests.
- Do not embed secrets, credentials, or privileged data in lazy-loaded frontend bundles.
- Ensure stale requests cannot repopulate protected UI after logout, account deactivation, role changes, or session revocation.
- Handle 401 and 403 responses consistently with the current application behaviour.
- Do not cache private responses in a way that allows one account or browser session to see another account's data.
- Do not weaken rate limits or security middleware to accommodate loading behaviour.

## 9. Accessibility and reduced-motion compatibility

- Loading indicators must have appropriate accessible status announcements without excessive screen-reader noise.
- Maintain keyboard navigation and focus when lazy components or dialogs mount.
- Move focus appropriately when a modal opens and restore it when it closes.
- Avoid layout shifts that disorient users.
- Respect the existing reduced-motion approach. Dynamic loading itself must not depend on animation to communicate state.
- Ensure touch and small-screen layouts remain usable.

## 10. Testing strategy

Add or update automated tests to verify:

- Direct navigation and refresh on every lazy-loaded route.
- Route chunks load successfully and failures show a recoverable fallback.
- Optional components load when opened and are not eagerly loaded on unrelated screens.
- Admin data is requested only when the relevant section is opened.
- Rapid navigation does not display stale responses in the wrong section.
- Caching and invalidation behave correctly after mutations.
- Loading, empty, error, retry, and authentication-expiry states.
- Role restrictions remain enforced by the backend.
- Logout, session revocation, and account deactivation prevent stale private data from reappearing.
- Public pages and the PWA continue to function.
- Existing frontend quality, backend, and end-to-end CI suites remain green.

Use deterministic network interception or test fixtures for loading-state tests. Avoid tests that rely on arbitrary long sleeps; wait for explicit UI or network conditions.

## 11. Performance verification

After implementation:

- Compare the same baseline routes and devices under equivalent conditions.
- Report initial JavaScript size, route chunk sizes, and key performance metrics.
- Confirm that initial pages transfer less unnecessary code and data.
- Check that navigation to deferred sections remains acceptably responsive.
- Verify that caching reduces repeated requests without showing stale or unauthorized data.
- Investigate regressions rather than hiding them by increasing timeouts.
- Document any feature that was intentionally left eager and why.

Do not set arbitrary performance targets before measuring the current application. Propose targets based on the baseline and actual user experience.

## 12. Implementation order

Implement in small, reviewable stages:

1. Audit and record baseline.
2. Introduce route-level code splitting for suitable routes.
3. Add component-level loading for large optional admin features.
4. Move non-critical admin data requests to section-level loading.
5. Add or refine caching, invalidation, and safe prefetching.
6. Optimize images and document previews.
7. Add loading and error-state polish.
8. Add regression tests and compare performance with baseline.

Keep each stage independently testable. Avoid combining unrelated refactors with the loading work.

## 13. Git and delivery instructions

- Work on the dedicated branch `docs/dynamic-loading-implementation-plan` for this plan's documentation only; create a separate implementation branch when the implementation is authorized.
- Do not merge or deploy without explicit approval.
- Do not open a pull request until explicitly requested.
- Keep commits authored by the repository owner, `StefPo09`, when making authorized repository changes.
- Do not commit credentials, environment files, production data, or generated build artifacts.
- Report files changed, tests run, performance evidence, and any remaining limitations.

## Acceptance criteria

- The initial public page and login experience do not eagerly load unrelated large features.
- Suitable routes and optional components are split and loaded on demand.
- Admin data is fetched when needed, with safe cancellation, caching, and invalidation.
- Media loading avoids unnecessary transfer and layout shifts.
- Loading, empty, error, retry, and authentication states are clear and accessible.
- Existing security, permissions, session behaviour, and application functionality remain intact.
- Automated regression tests pass.
- Performance is compared against a recorded baseline, with results documented.
- No pull request, merge, or deployment is created without explicit authorization.
