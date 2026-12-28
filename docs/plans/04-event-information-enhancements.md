# Plan 4 — Event information and calendar enhancements

## Purpose

Make it easier for students to understand what an event is, whether it is relevant to them, and how to participate. Extend the existing event calendar and event detail pages rather than rebuilding them.

## Existing functionality to preserve

The application already has a public /evenimente calendar, month navigation, future/past filtering, individual /evenimente/<slug> pages, event dates and locations, optional cover-image URLs, admin event management and downloadable .ics calendar files. Event creation permissions are already role-controlled. The README states that registration is not currently enabled and no student registration data is collected.

## Proposed improvements

1. Add an optional event category, using a controlled set that can be maintained without creating an unwieldy taxonomy (for example: cultural, educational, volunteering, competition, sports, council meeting/public activity).
2. Add an optional intended-audience field written in plain language. Avoid implying that an event is open to everyone if organisers have not confirmed this.
3. Add optional registration information:
   - Registration required/not required/unknown.
   - External registration URL, if one exists.
   - Registration deadline, if applicable.
   - A short note explaining eligibility or participation requirements.
   Do not collect student personal data in this feature. Registration should remain external unless a separate privacy and safeguarding review explicitly approves an internal system.
4. Add optional official information links and organiser contact route, using only approved public contact details.
5. Make event status explicit: upcoming, ongoing, completed or cancelled. Derive status from dates where possible; cancellation must be an editorial state and must override date-derived status.
6. Show a clear cancelled/rescheduled notice and preserve the event page for students who already have the link.
7. Add a Google Calendar action alongside the existing .ics download. Use a correctly encoded Google Calendar event URL; retain .ics as the interoperable option. Verify timezone and all-day event semantics.
8. Add useful filters for event category and upcoming/past events without making the calendar difficult to use on mobile.
9. Improve event cards with the key facts students need: date/time, location, title, concise summary and relevant status. Avoid excessive card metadata.
10. Ensure individual event pages have accurate social preview metadata and a useful shareable URL.

## Admin workflow

- Extend the existing event form and detail editor.
- Validate URLs (HTTPS preferred), deadlines, date/time ranges and optional fields.
- Make it obvious when registration is external and avoid suggesting a registration link exists when it does not.
- Preserve current event creation permissions and enforce them in the API.
- Allow an authorised editor to mark an event cancelled/rescheduled and provide a public explanation.
- Do not add internal attendee lists or private registration data.

## Data and timezone design

Inspect the current Event model/schema and date handling before adding fields. Determine whether current events are timed or all-day and retain backward compatibility for existing records. Use explicit timezone semantics appropriate for school events in Romania; never silently interpret a local event time as UTC. Add migration defaults that leave old events valid. Keep .ics and Google Calendar output consistent.

## Testing and acceptance criteria

- Existing calendar navigation, event pages and .ics downloads continue working.
- Existing events remain readable after migration.
- Categories, audience, optional registration links/deadlines and statuses render correctly.
- Cancelled/rescheduled status is clear and cannot be mistaken for an upcoming event.
- Google Calendar links encode title, description, location, start/end and timezone correctly.
- External links are validated and safely opened.
- Permissions are tested at API level.
- Mobile calendar and event detail pages are usable with keyboard and assistive technology.
- Add backend, frontend and end-to-end tests; run all CI checks.

## Out of scope

Internal registration database, attendance tracking, payment, student accounts, QR check-in, event staff task management and automatic messaging to attendees.

## Decisions after inspecting the code (2026-12-28)

- Event times were already stored as Romanian wall-clock time without an offset. That stays; values sent with an offset are converted. No all-day events exist, so none were added.
- Without an end time an event counts as ongoing until the end of its start day; calendar exports give it one hour.
- `cancelled` was a hidden publication state. It is now public; rows cancelled before the change are archived by the migration.
- "Rescheduled" is a flag next to the publication state, with an optional public explanation shared with cancellation.
- Creation stays with admin, president and secretary; changes (including cancellation) stay with the admin.
- New links must be HTTPS. Registration link and deadline are accepted only when registration is required.
- Staff notification e-mails treated event times as UTC and showed them 2-3 hours late; fixed here.
