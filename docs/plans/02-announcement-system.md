# Plan 2 — Public announcement system improvements

## Purpose

Make official notices easier for CNEAB students to recognise, find and understand. This plan extends the existing news/posts functionality; it must not create a second, competing publishing system.

## Existing functionality to preserve

The project already has public news on the homepage and in the /noutati archive, individual /noutati/<slug> pages, publication dates, optional cover-image URLs, draft/published/archived states, Open Graph metadata, admin management and email/in-app notifications for content events. Inspect the current Post model, API schemas, frontend components and permissions before changing anything.

## Student-facing improvements

1. Add a clear content type or category distinction for notices where useful, such as Important, General, Opportunity and Event update. Reuse an existing post type/category field if it already expresses this distinction.
2. Add optional tags to help students understand and filter topics. Keep the tag vocabulary controlled enough to avoid near-duplicate tags.
3. Support pinned notices. Pinned content should be visually identifiable and ordered predictably, with a limit or clear editorial rule to prevent every post becoming pinned.
4. Support an optional expiration/unpin date for time-sensitive notices. Expired notices should no longer appear in the active/pinned area, but should remain available in the archive unless an authorised editor archives them.
5. Support scheduled publication only if the existing deployment architecture has a reliable scheduler/background mechanism. Do not add a fragile in-process timer that stops when the app restarts. If scheduling infrastructure is not present, document it as a later phase and implement safe manual publishing first.
6. Make important notices visually distinct but consistent with the official CȘE CNEAB brand. Do not rely on colour alone to communicate importance.
7. Provide clear published/updated dates, category labels and a readable summary. Avoid excessive metadata.
8. Add sensible archive filters by category/tag and preserve existing archive behavior.
9. Keep article URLs stable when titles are edited; do not break existing shared links or SEO metadata.

## Admin workflow

- Extend the existing post editor and admin list rather than creating a separate announcement editor.
- Allow authorised editors to choose category/type, tags, pin state and optional expiration.
- Display validation and publication state clearly.
- Preview how the notice will appear on the homepage, archive and individual page before publishing if this can be added without duplicating the renderer.
- Record who published or changed important fields only if compatible audit metadata already exists; do not invent an incomplete audit system in this task.
- Ensure notification emails and admin notifications remain accurate and are not sent as if a draft were public.

## Data/API considerations

Inspect the Post model and migrations. Prefer adding optional fields to the existing post entity. Add database constraints/indexes for common public queries, such as published status, category and publication date, only after examining actual query patterns. Public endpoints must return published, non-expired content according to one consistent server-side rule. Use timezone-aware dates and define how expiration boundaries are interpreted.

## Editorial rules

Important notices must contain the action students need to take, the relevant deadline and a contact/official source where appropriate. Do not use urgency labels for ordinary news. Expired content should not be silently deleted.

## Testing and acceptance criteria

- Existing news, results and article URLs continue to work.
- Pinned notices appear in the intended position and obey the pinning rule.
- Expiration removes a notice from active placements without destroying archive history.
- Drafts remain private.
- Filters and category labels work on mobile and desktop.
- Scheduling, if implemented, survives process restarts and has tests for timezone/boundary behavior.
- Notification behavior is tested for draft, publish, update and archive transitions.
- Add API, model/migration, frontend and end-to-end tests. All existing CI checks must pass.

## Out of scope

A separate CMS, student login, push notifications, a newsletter subscription system, internal task assignment or duplicating the existing news feed.

## Implementation guidance for Claude

Inspect the current post/news implementation first and write down which requested capabilities already exist. Implement only genuine gaps, preserve current data and URLs, and avoid unnecessary schema changes. Do not merge or deploy.