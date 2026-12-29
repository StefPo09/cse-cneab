# Plan 10 — React rendering efficiency

## Goal
Reduce avoidable React renders and expensive repeated calculations in interactive lists and dashboard views, improving responsiveness without introducing premature memoization or changing behavior.

## Repository context
The application contains public news, events, team and poll interfaces, plus a substantial admin dashboard with tables, notifications and management views. The repository already has a separate plan for admin code splitting and a plan for reducing background polling. This plan addresses work performed during React rendering after data is available.

## Scope
1. Profile representative public and admin interactions with React DevTools Profiler.
2. Identify components that render frequently or perform expensive work during render.
3. Trace state ownership and prop changes that cause avoidable re-renders.
4. Reduce unnecessarily broad state updates and pass stable, minimal props where practical.
5. Memoize expensive derived data only when profiling shows a benefit.
6. Virtualize long lists only if realistic record counts and profiling show rendering cost warrants it.
7. Preserve predictable component behavior and readable code.

## Candidate areas to inspect
- News and events lists and their cards.
- Team member grids.
- Poll options and voting result displays.
- Admin tables, account lists and notification panels.
- Large forms whose state changes currently cause unrelated sections to re-render.

These are investigation targets, not assumptions that each currently has a performance defect.

## Implementation guidance
- Record a baseline profile before modifying components.
- Distinguish parent renders, changed props, context updates and local state updates.
- Keep state close to the components that own it; avoid placing frequently changing state at an unnecessarily high level.
- Split components when it creates a meaningful rendering boundary, not simply to increase file count.
- Use `React.memo`, `useMemo` and `useCallback` only when referential stability prevents measurable repeated work.
- Avoid expensive deep comparisons and memoizing trivial calculations.
- Ensure memoized callbacks do not capture stale state or omit dependencies.
- For derived lists, avoid sorting/filtering repeatedly on every unrelated render; preserve correct updates when source data changes.
- Consider list virtualization only for genuinely long lists. Preserve keyboard navigation, screen-reader semantics, focus behavior and stable item keys.
- Do not weaken data freshness, optimistic update correctness or form validation to reduce renders.
- Keep React Strict Mode behavior and development diagnostics in mind when interpreting render counts.

## Measurement
Compare before/after profiles for:
- Render count and commit duration during common interactions.
- Long tasks and input responsiveness.
- CPU work when filtering, opening a dashboard section, changing a form field or voting.
- Memory usage and interaction correctness if virtualization is introduced.

Use representative production-like data volumes; tiny fixtures can hide real list costs.

## Tests
- Add focused regression tests for state updates and derived list behavior.
- Verify editing one field does not cause unrelated state to be lost.
- Verify list filtering, sorting, pagination and selection remain correct.
- Verify memoized components update when every relevant prop or state value changes.
- Verify keyboard and screen-reader access if list rendering structure changes.
- Existing frontend lint, type-check, build, accessibility and E2E suites pass.

## Acceptance criteria
- Each optimization is justified by a reproducible profile.
- At least one meaningful render or interaction bottleneck is improved, or the audit documents that no change is warranted.
- No stale closures, missed updates, focus regressions or unnecessary complexity are introduced.

## Out of scope
- Adding memoization indiscriminately.
- Rewriting the app with another UI framework.
- Introducing virtualization for short lists.
- Changing business logic or visual design.
- Treating development-only render counts as a substitute for user-visible performance.

## Findings from the baseline profile (2026-12-29)
Admin code splitting and server-rendered public lists have shipped since this
plan was written. Profiled a `next build --profile` with stubbed data:

| Interaction | Components | DOM elements re-rendered |
| --- | --- | --- |
| Admin content open, idle 11 s | 2266 | 13614 |
| Admin notifications, idle 11 s | 14 | 2074 |
| FAQ search, 8 keystrokes (40 questions) | 336 | 2656 |
| News search, 8 keystrokes (12 posts) | 400 | 856 |
| Events, two filter clicks (40 events) | 488 | 1715 |
| Documents search, 8 keystrokes (12 documents) | 16 | 1024 |
| Polls, idle 5 s (10 polls with a countdown) | 6 | 1698 |

### Changes justified by it
1. `useResource` keeps the previous data when a refresh returns the same answer.
2. Admin sections are memoised and the panel context is stable, so a new
   notification does not re-render the open section.
3. A poll vote arriving does not re-render the article and document forms.
4. Public cards and FAQ entries are memoised, so typing and filtering skip them.
5. The poll countdown re-renders only itself.

Virtualisation is not warranted: public feeds are paginated and typing in forms
does not re-render (uncontrolled inputs).
