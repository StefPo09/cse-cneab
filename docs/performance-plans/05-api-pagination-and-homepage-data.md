# Plan 05 — API pagination, list payloads and homepage data

## Goal
Reduce unnecessary API transfer and frontend processing as the number of announcements, events, documents and other public records grows.

## Repository findings
Backend list endpoints already support pagination and bounded limits. However, several frontend helpers request up to 100 records for public archives, and the homepage event helper requests a broad event list even though the homepage displays only a small upcoming subset. Public documents and archives also retrieve larger collections than the initial view may need.

## Scope
1. Keep existing backend pagination and maximum page-size safeguards.
2. Make public archive pages consume pagination incrementally.
3. Add server-side search/filter parameters only where client-side filtering becomes costly or transfers too much data.
4. Introduce a narrowly scoped homepage summary endpoint or query for the small set of items actually displayed.
5. Review list response fields and avoid returning large content bodies when cards only need summaries.
6. Preserve stable ordering and avoid missing or duplicate records when new content is published during pagination.

## Implementation guidance
- Prefer cursor pagination when a stable cursor can be implemented safely; otherwise use deterministic page/offset pagination with a unique tie-breaker.
- Keep page size bounded server-side; never trust a client-provided unlimited limit.
- For news cards, return only fields needed by the card; retrieve full article content on the detail page.
- For the homepage, retrieve only the newest published items and next relevant published events, with ordering and timezone behavior documented.
- Avoid creating multiple endpoints that duplicate the same business logic. Extract reusable query functions where practical.
- Preserve public visibility filters in every query.
- Add clear loading, empty, error and Load More states.
- Prevent duplicate concurrent Load More requests and preserve existing results on a failed next-page request.
- Keep search normalization and Romanian text behavior consistent.
- Do not change poll voting or privacy semantics as part of general pagination work.

## Tests
- First page and subsequent pages return deterministic, non-overlapping records.
- Page size is bounded.
- New content does not cause obvious duplicate or skipped items under the chosen pagination strategy.
- Unpublished/private records never appear.
- Homepage endpoint returns only the intended small result set.
- List responses omit unnecessary large fields while detail responses remain complete.
- Search, filters and Load More work with Romanian diacritics.
- Existing API compatibility and frontend tests pass.

## Acceptance criteria
- Initial public pages transfer only the records and fields they need.
- Archives can grow beyond the initial page without loading all records at once.
- Homepage requests are proportionate to the content displayed.
- Pagination remains secure, deterministic and accessible.

## Out of scope
- Removing existing backend pagination.
- Raising maximum page sizes to hide frontend inefficiency.
- Adding a search engine service without evidence it is necessary.
