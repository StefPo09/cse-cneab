# Dynamic loading and skeleton screens: final plan

## Status and results

Implemented on `feat/dynamic-loading`, which builds on `feat/animations`.

Measured on the production build with a stubbed API, opening each page as an administrator. JavaScript sizes are uncompressed.

| Page | Before | After |
|---|---|---|
| `/admin`, data requests after `/auth/me` | 12 | 1 |
| `/admin`, JavaScript | 576 KB | 556 KB |
| `/`, data requests | 3 | 3 |
| `/`, JavaScript | 575 KB | 538 KB |

The JavaScript saving on `/admin` is small because most of what loads is the framework. The clear gain is in requests and in what is polled. LCP, INP and CLS were not measured.

One difference from the text below: after a save, a section reloads its own data and the notifications, and a background failure now shows the server's message without the earlier "Unele secțiuni nu au putut fi actualizate" prefix.

## Context

`docs/dynamic-loading-implementation-plan.md` (written by ChatGPT) is a generic checklist. Checked against the code, the real problems are:

- **Wrong messages while loading.** `/sondaje` and `/documente` show "nu au putut fi încărcate" until the data arrives (`null` means both "loading" and "failed"). Admin sections say "Nu există…" before their data arrives.
- **The admin panel loads everything at once.** Opening `/admin` as admin sends 12 data requests after `/auth/me`, and downloads the code of every section. Any save reloads 9 of them. Polls are re-requested every 5 s even when nobody is looking at them.
- **Plain "Se încarcă..." text** elsewhere, so the page jumps when content appears. A failed load has no retry button.

Result: the admin panel opens one section at a time and loads only that section; public content shows shimmer skeletons shaped like the final content; every failure can be retried.

### Decisions made with the user
- Admin: one section at a time.
- Skeletons: shimmer, static under reduced motion.
- Start only after `feat/animations` is merged.
- No "Load more" now (stays in performance plan 05).

### Removed from the ChatGPT plan, and why
| Removed | Reason |
|---|---|
| Route-level splitting | Next.js already does it |
| Lazy charts, editors, document previews | No such libraries; previews already mount only on click |
| Cache layer and data prefetching | Admin data must stay fresh and private; keeping visited sections in memory is enough |
| Image work | `next/image` already lazy-loads and reserves space; the rest is performance plan 04 |
| Server rendering of public lists | Performance plan 01; these skeletons can be reused there as Suspense fallbacks |
| Pausing polling in hidden tabs | Performance plan 06 |

## Step 1: Shared building blocks
- **`src/lib/use-resource.ts`** (new): `useResource(load, { intervalMs? })` returns `{ data, status: "loading" | "ready" | "error", error, refresh, setData }`.
  - A `null` result (public getters in `lib/api.ts`) counts as a failure, so those getters do not change.
  - Loaded data stays visible during refreshes and after a failed refresh.
  - Late responses are ignored; a poll is skipped while the previous one is still running.
- **`src/components/skeleton.tsx`** (new): a `Skeleton` block plus one layout per content type: post card, event card, compact event row, team card, document card, poll, member profile, article, admin list, admin form. Reuse the real containers (`brand-card`, `admin-panel`, same grids and aspect ratios).
  - Shapes are `aria-hidden`; one `role="status"` with the existing Romanian "Se încarcă…" text, `sr-only`, per region.
- **`src/components/load-error.tsx`** (new): message plus "Încearcă din nou".
- **`globals.css`**: `.skeleton` in `brand-navy-soft`. The shimmer lives inside `prefers-reduced-motion: no-preference`. Shapes appear after about 150 ms so fast responses do not flash; the space is reserved at once and content is never delayed.

## Step 2: Public pages
Replace each hand-written `useEffect` with `useResource`, then render skeleton / error with retry / empty / content:
`community-feed`, `news-archive`, `results-archive`, `events-list`, `team-grid`, `public-documents`, `public-polls`, `member-profile`.

- `community-feed`: news and events load independently, so one does not wait for the other.
- `public-polls`, `public-documents`: fixes the false error message.
- `member-profile`: keeps its single "Profilul nu este disponibil" message (the getter cannot tell 404 from failure) and gains a retry button.
- The three `[slug]/loading.tsx` files render the article skeleton.
- `team-presentation-copy` stays as is: it already shows useful default text.

## Step 3: Admin panel, one section at a time
**Split** `admin-dashboard.tsx` (1,936 lines) into section files next to the existing `admin-accounts.tsx`, `admin-bans.tsx`, `admin-emails.tsx`: feedback, events, profile, team, content. Markup and form logic move unchanged; shared helpers go to a small module. The dashboard keeps sign-in, role checks, header, menu and notifications.

**Navigation**
- The active section comes from the URL hash, using the current IDs (`#sesizari`, `#continut`, …). Refresh, back/forward and existing notification links keep working.
- Default is `#notificari`. A hash that is unknown or not allowed for the role also opens it.
- Notification links to `/admin#…` become plain `<a>`: Next's `<Link>` changes the hash without firing `hashchange`.
- The active menu link gets `aria-current` and a visible style. After a menu click, focus and scroll move to the section heading (needed on phones, where the menu is above the content).
- "Profilul meu" appears when `user.member_id` is set, so the menu no longer needs the member list.

**Code:** sections use `next/dynamic` with a skeleton. Hovering or focusing a menu link preloads that section's code, never its data. An error boundary handles a failed download (typical right after a deploy) with a "Reîncarcă pagina" button.

**Data per section**
| Section | Requests | Refresh while open |
|---|---|---|
| Notificări (always loaded, for the badge) | notifications | 5 s, as now |
| Sesizări / Cutia cu idei | feedback, only the list needed | 30 s, as now |
| Evenimente | events | – |
| Profilul meu | team members | – |
| Prezentarea BEx | presentation, team members | – |
| Conținut site / Sondaje | polls; posts and documents for admin only | polls 5 s, as now |
| Conturi | accounts, team members | – |
| Browsere blocate / E-mailuri | own endpoint | 30 s, as now |

- Visited sections stay inside React `<Activity>`: unsaved text survives switching, polling stops while hidden, and data refreshes on return.
- After a save, reload only that section and the notifications. Success and error messages appear in that section.

**Session safety**
- `adminRequest` throws an `ApiError` (extends `Error`, adds `status`), so existing `error.message` uses still work.
- 401: go to `/admin/login`; the panel unmounts and its data is gone. Unsaved text is lost in that case.
- 403: ask `/auth/me` again, so a changed role updates the menu and a ban follows the existing redirect.
- No backend, permission, rate-limit or service worker changes.

## Step 4: Tests
New file `frontend/e2e/dynamic-loading.spec.ts`. It falls into the existing `public-site` group automatically, so `check.py` and `ci.yml` need no change. Responses are held with a promise the test releases, not with sleeps.

- Skeleton, then content, on each public list; `/sondaje` and `/documente` show no error while loading.
- Empty response shows the empty message; failure shows the error and retry works.
- News appear while events are still pending.
- Reduced motion: no shimmer animation.
- Skeleton and loaded card share the same grid and image ratio.
- Opening `/admin` requests only `/auth/me` and notifications; opening a section requests only its data.
- Hash links, refresh, back button and a notification link open the right section; a forbidden hash falls back to notifications.
- Fast switching never shows data in the wrong section; unsaved text survives switching.
- Polls stop being requested after leaving their section.
- 401 leads to login and removes private content; a blocked section chunk shows the reload button.

Existing tests to adapt because sections no longer share one page: accounts helper opens `/admin#conturi`, the ban test then goes to `#browsere-blocate`, the e-mail test opens `/admin#emailuri`. Their assertions stay the same.

## Step 5: Documentation
- Replace `docs/dynamic-loading-implementation-plan.md` with this plan, including before/after numbers.
- Mark performance plan 03 as done and note in 06 what remains.
- Update the admin panel description in `CLAUDE.md`.
