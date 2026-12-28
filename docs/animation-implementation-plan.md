# Animations for the CȘE CNEAB site and admin panel (final plan)

## Context

The first draft of this plan (written by ChatGPT) asked for subtle, institutional motion. Its principles are good and stay. It was written without seeing the code, so it listed things the app does not have (modals, toasts, collapsible sidebar, custom dropdowns) and things already done (nav underline, button colour transitions, global reduced-motion rule).

This version covers only what exists. The result should feel more polished without delaying content or changing copy, layout, permissions, API calls or form logic. No new dependency, and no new client-side JavaScript.

## Decisions

| Topic | Decision |
|---|---|
| Admin success/error message | Sticky at the top while scrolling, with a fade-in; stays until the next action |
| Homepage scroll reveal | Yes, CSS only; browsers without support show the sections normally |
| Current page highlighted in navigation | Left out |
| Skeletons | Left out; loaded content fades in instead |
| Login, password reset and ban messages | Never animated: they appear at once |
| Dashboard card entrance, page transitions, animated `window.confirm` / `<select>` | Left out: no benefit, or native browser UI |

## Changes

### 1. Foundation: `frontend/src/app/globals.css`

- Tokens in `:root`: `--motion-fast: 150ms` (controls), `--motion-base: 200ms` (cards, menus, messages), `--motion-slow: 400ms` (hero, poll bars), and one ease-out curve, `--motion-ease`. Replace the existing `160ms ease` values with them.
- Keyframes define only the `from` state, so the normal state is always the visible one: `fade-in`, `rise-in` (opacity + 12px), `drop-in` (-4px), `grow-x`.
- All new motion goes inside `@media (prefers-reduced-motion: no-preference)`. The existing reduced-motion rule stays, but it does not reach `::details-content` or scroll-driven animations.
- Classes stay unlayered next to `.brand-card`, because unlayered CSS overrides Tailwind utilities.

### 2. Public site

- **Hero** (`app/page.tsx`): heading, description and buttons use `rise-in`, 80 ms apart, finished within about 600 ms. The photo and header do not move. Buttons are clickable from the start.
- **Scroll reveal** (`app/page.tsx`, `community-feed.tsx`): on the inner wrapper of Despre, Noutăți, Viziune/Misiune and Echipa.
  - Uses `animation-timeline: view()` inside `@supports`, range `entry 0px` to `entry 200px`, fill `backwards`. It follows scrolling, so it reverses when scrolling back up.
  - Not on the idea and complaint forms. Switched off by `:focus-within`.
  - Change `overflow-hidden` to `overflow-clip` on the homepage `<main>`; otherwise `main` counts as the scroll container and the effect breaks.
- **Clickable cards** (`post-card.tsx`, `team-grid.tsx`): new `.brand-card-link` class with a 3px lift and stronger shadow, only under `(hover: hover)`.
  - Informational cards and event cards do not lift, because the whole card is not a link.
  - Replaces `hover:shadow-md` on team cards, which `.brand-card` currently overrides.
  - Show the focus ring on the whole post card; `overflow-hidden` currently clips it.
- **Menus** (`app/page.tsx`): "Mai multe" and the mobile menu keep native `<details>` and get a `.motion-disclosure` class. Opacity transitions on `::details-content` when opening and closing; the content slides 4px on opening. No transform on `::details-content`, since it would reposition the absolute panel. Browsers without support open and close instantly.
- **Buttons**: 1px pressed movement on enabled `<button>` elements, plus a `.pressable` class on the homepage header and hero links. Existing hover and focus styles stay.
- **Loaded content**: `fade-in` on the list container that replaces "Se încarcă..." in the feed, team, events, news, results, documents and polls. Filtering must not replay it.
- **Polls** (`public-polls.tsx`): result bars grow from the left after voting, using `transform` instead of `width`. Numbers show immediately.
- **Idea and complaint forms**: the confirmation message fades in.

### 3. Admin panel

- **Message box** (`admin-dashboard.tsx`): add `.admin-notice`: sticky, above the `z-10` edit panels, limited height with scrolling for long errors.
  - Use the opaque `bg-alert-red-bg` and `bg-status-success-bg` tokens, because the current backgrounds are transparent.
  - `html:has(.admin-notice)` gets `scroll-padding-top`, so the box does not cover anchors or focused fields.
  - Keep `role="alert"` / `role="status"` and the `runAction` logic unchanged.
- **Local messages** in Accounts, Bans and E-mails: `fade-in` only.
- **"Editează" and detail panels**: reuse `.motion-disclosure`. The 5-second refresh must not replay it or close a panel.
- **Notifications**: opacity and background transition when marked as read.
- **Poll bars**: smooth transition when the vote count refreshes.
- **Inputs and buttons**: transition for border, focus shadow and disabled opacity.

### 4. Documentation

Replace the contents of `docs/animation-implementation-plan.md` with this version. Other plans are not touched.

## Tests

New file `frontend/e2e/animations.spec.ts`, with API calls stubbed as in `public-site.spec.ts`. The `public-site` group picks it up automatically (`--grep-invert`), so `check.py` and `ci.yml` need no change.

1. Hero runs its entrance and ends fully visible.
2. With reduced motion: no hero or reveal animation, everything visible, and menus still work.
3. A section reached by scrolling or by `/#echipa` ends fully visible.
4. A clickable card lifts on hover; an informational card does not.
5. Both menus open and close with the keyboard, and closed links cannot be focused.
6. The admin message stays in view after an action far down the page, for success and for error.
7. An open admin panel stays open through a data refresh, without replaying its animation.
8. The login error has no animation.

Existing tests are not weakened.

## Verification

- From the repository root, `python scripts/check.py` passes, including `coverage`.
- In a real browser, check the homepage, `/evenimente`, `/echipa`, `/sondaje` and `/admin` at 375, 768 and 1280 px:
  - normal and reduced motion;
  - keyboard only;
  - no horizontal scrolling after the `overflow-clip` change;
  - no layout shift or hydration errors in the console.
- Compare homepage LCP before and after. If the hero entrance makes it worse, remove the fade from the heading.
