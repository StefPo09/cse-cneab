# Plan 09 — JavaScript delivery and hydration audit

## Goal
Reduce the amount of JavaScript downloaded, parsed, executed and hydrated on public pages and the admin entry point. Improve responsiveness on mid-range phones and slower connections without removing functionality.

## Repository context
The frontend uses Next.js 16 and React 19. The application already has a separate admin dashboard code-splitting plan. This plan is complementary: it focuses on reducing unnecessary client-side JavaScript and hydration, not merely splitting admin sections into separate chunks. The root layout loads shared font and application components, and public data components have historically included client-side fetching.

## Scope
1. Establish route-level JavaScript and hydration baselines for representative public pages and the admin entry point.
2. Inventory all `"use client"` boundaries and determine which components genuinely need browser APIs, state, effects or event handlers.
3. Move static presentation and read-only content to Server Components where appropriate.
4. Narrow Client Component boundaries so interactive controls do not force entire page sections to hydrate.
5. Audit dependencies and imports for oversized packages, duplicate utilities and modules used only by one route.
6. Verify public routes do not download admin-only modules or privileged UI code.
7. Review third-party scripts and defer, remove or load them only where justified.

## Implementation guidance
- Use the Next.js App Router and React Server Components as intended; do not convert every component to a Server Component mechanically.
- Keep browser-dependent behavior, forms, voting controls, filters, menus and other interactive pieces client-side.
- Pass serializable, minimal props across Server/Client boundaries. Avoid passing large content objects when a small view model is sufficient.
- Avoid importing server-only modules from client components. Use explicit server-only boundaries where supported.
- Inspect actual production bundle output before replacing dependencies or writing custom alternatives.
- Prefer direct imports over broad barrel imports when they cause unrelated modules to enter a client chunk.
- Remove duplicate polyfills or utilities only after confirming browser support requirements.
- Defer nonessential third-party scripts and ensure they do not block rendering or interaction.
- Preserve accessibility, metadata, SEO, error states, authentication and role checks.
- Do not use memoization as a substitute for reducing unnecessary client boundaries.
- Keep this plan separate from admin section code splitting: coordinate changes to avoid duplicate work.

## Measurement
Capture before/after:
- Initial JavaScript bytes transferred for key routes, compressed and uncompressed where available.
- Number and size of route chunks.
- Hydration/long-task activity on representative mobile-class hardware or a consistent throttled profile.
- LCP and INP distributions when real-user data is available.
- Build output and dependency graph changes.

## Tests
- Production build succeeds and route bundles are inspected.
- Public pages do not load admin-only chunks.
- Static content is present in server-rendered output where expected.
- Interactive controls still work after narrowing Client Component boundaries.
- No server secrets or privileged data enter client bundles.
- Authentication and role restrictions remain enforced by the backend.
- Existing lint, type-check, accessibility and E2E suites pass.
- A before/after report demonstrates a meaningful reduction or records why a proposed change was not beneficial.

## Acceptance criteria
- At least one measured source of unnecessary client JavaScript or hydration is removed.
- Key routes show reduced initial JavaScript or main-thread work without functional regression.
- Public and admin route boundaries remain correct.
- Changes are supported by production-build measurements rather than assumptions.

## Out of scope
- Rebuilding the frontend architecture.
- Replacing React or Next.js.
- Removing required interactions to improve synthetic scores.
- Duplicating the separate admin dashboard code-splitting plan.
- Adding a new state-management framework without demonstrated need.

## Audit findings (2026-12-29)
What the production build showed, and what this changes in the plan.

- `src/lib/api.ts` held public and staff requests in one module, so every public page downloaded the staff client and the passkey code. **Fix:** move staff requests to `src/lib/admin-api.ts`; the install prompt, which is on every page, asks who is signed in by itself.
- The homepage links to `/admin/login`, and Next.js prefetched the sign-in code when the link came into view. **Fix:** `prefetch={false}` on those links.
- No third-party scripts; the QR library is already in the lazy admin events section. Nothing to do.
- Turning data components (team, profile, presentation) into Server Components: **not done**. Their client versions stay as the fallback and refresh data when a page is shown again, so no code would leave the bundle.
- `web-vitals.tsx` is left as it is: plan 08 builds on it.
- Hydration and long tasks: measured with a 4x CPU throttle, too noisy on a development machine to support a claim. Script bytes are the measured result.
