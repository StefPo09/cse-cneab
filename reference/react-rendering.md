# React rendering

What must not render again, and how that was measured.

## Rules
- `useResource` keeps the previous object when a refresh returns the same
  answer, so polling renders nothing until something changes.
- Admin sections are memoised and the panel context value is stable. A new
  notification renders the menu and the notification list, not the open form.
- The article and document forms of the content section are memoised, because
  poll results arrive every few seconds. `run` from `useAdminAction` is stable
  for them.
- Public post, event and document cards, FAQ entries and polls are memoised.
  Their props must stay stable: no inline objects, arrays or callbacks.
- Time-dependent UI uses `useClock`, which renders a component only when the
  value it derives changes. The poll countdown is the only part that renders
  every second.

`frontend/e2e/render-efficiency.spec.ts` checks these: an element React did not
render again keeps the same props object.

No list is virtualised: public feeds are paginated and typing in forms renders
nothing (the inputs are uncontrolled). Calculations are not memoised; none
showed up in the profile.

## Profile (2026-12-29)
`next build --profile --no-mangling`, desktop Chromium, stubbed API, counting
the components React rendered and the DOM elements given new props.

| Interaction | Components before → after | Elements before → after |
| --- | --- | --- |
| Admin content open, idle 11 s | 2266 → 0 | 13614 → 0 |
| Admin notifications, idle 11 s | 14 → 0 | 2074 → 0 |
| FAQ search, 8 keystrokes (40 questions) | 336 → 16 | 2656 → 96 |
| News search, 8 keystrokes (12 posts) | 400 → 16 | 856 → 88 |
| Events, two filter clicks (40 events) | 488 → 168 | 1715 → 595 |
| Documents search, 8 keystrokes (12 documents) | 16 → 16 | 1024 → 64 |
| Polls, idle 5 s (10 countdowns) | 6 → 60 | 1698 → 60 |
| Polls, choose an option | 2 → 11 | 566 → 37 |

The poll rows count more components because one large component became many
small ones; the elements show the work that went away.
