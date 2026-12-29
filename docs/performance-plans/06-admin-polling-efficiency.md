# Plan 06 — Admin dashboard background polling

**Partly done.** Feedback, polls, browser bans and e-mails are polled only while their section is open, and a poll is skipped while the previous one is still running. Still to do: pausing in hidden tabs and backing off after repeated failures (notifications are still polled every 5 seconds).

## Findings added before implementation
- All polling goes through `useResource` (`frontend/src/lib/use-resource.ts`), so visibility and backoff belong there.
- `refresh()` called after a change or on retry can run alongside a poll already in flight. It must wait and then run once.
- A read that never answers would block its resource, so staff GET requests need a time limit. Changes are never aborted.
- `pwa-install-prompt.tsx` calls `/auth/me` every 30 seconds, also in hidden tabs.
- Polling pauses completely while hidden: the unread badge is not visible then, and important items are also e-mailed.
- Intervals stay as they are and move to one module; failures double the wait, up to 5 minutes.

## Goal
Reduce unnecessary background API traffic and prevent overlapping refreshes while keeping important admin notifications and operational information reasonably current.

## Repository findings
The admin dashboard currently uses periodic browser timers to refresh notifications, feedback and poll information. This is useful, but polling can continue while the browser tab is hidden and requests can overlap if a request takes longer than the polling interval.

## Scope
1. Pause or greatly reduce nonessential polling while the tab is hidden.
2. Refresh relevant data when the tab becomes visible again.
3. Prevent overlapping requests for the same resource.
4. Avoid refreshing data for sections that do not need background updates.
5. Preserve the existing notification and feedback behavior.
6. Keep polling intervals configurable and conservative.

## Implementation guidance
- Use the Page Visibility API with proper event-listener cleanup.
- Schedule the next refresh after the previous request completes, or guard each resource with an in-flight flag.
- Use AbortController where cancellation is safe and supported.
- Do not abort a mutation after the server may have committed it; this plan concerns background reads.
- Refresh immediately or shortly after visibility returns, with jitter/backoff if appropriate.
- Use exponential backoff for repeated transient failures and reset it after success.
- Keep existing data visible during background refresh.
- Do not show initial skeletons during every refresh.
- Ensure a failed refresh does not erase previously loaded data or falsely indicate that the data is current.
- Do not poll high-cost endpoints when the relevant section is closed unless the information is operationally critical.
- Consider a future push-based approach only if measured polling load warrants it; do not introduce WebSockets/SSE by default.

## Tests
- Polling pauses or slows while the tab is hidden.
- Visibility restoration triggers a refresh.
- Requests for the same resource never overlap.
- Timers and event listeners are cleaned up on unmount.
- Repeated failures back off without an infinite rapid retry loop.
- Existing data remains visible during refresh and on transient failure.
- Role-based data access and notification behavior remain unchanged.

## Acceptance criteria
- Background requests decrease when the admin tab is inactive.
- Returning to the dashboard refreshes stale operational data.
- No overlapping requests or timer leaks occur.
- The dashboard remains responsive and does not lose previously loaded content on refresh errors.

## Out of scope
- Replacing the notification system.
- Adding a real-time messaging infrastructure without measured need.
- Changing notification delivery or email queue semantics.
