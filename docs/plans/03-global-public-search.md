# Plan 3 — Global public website search

## Purpose

Give students one obvious way to find public information across CȘE CNEAB, instead of requiring them to know which section contains an answer.

## Existing functionality to preserve

The project already has search/filter behavior in at least the news archive and public documents area. Inspect the current search utility, page components, API routes and database query patterns. Reuse and consolidate existing behavior where possible; do not replace working local filters unnecessarily.

## Repository decisions (checked against `main`)

- There is no public-documents utility beyond `frontend/src/lib/search.ts` (diacritic folding) and the local filters on `/noutati` and `/documente`. Both filters stay.
- FAQ and a separate announcement model do not exist. Search covers `posts` (news and results), `events`, `documents` and `team_members`. When the FAQ ships, add it as one more source in the search service.
- Events have no categories. Documents have no page of their own: results link to `/documente#document-<id>`.
- Pattern: a results page at `/cautare?q=`, not an overlay, reached from a search link in every public header.
- `GET /api/v1/search` returns only what an anonymous visitor may see, whoever asks. Contact e-mail and contact URL of profiles are never searched.
- Strategy: a `search_rank` SQL function registered on the app's SQLite connections folds diacritics and ranks (exact title, phrase in title, words in title, words anywhere), then newest first. Only the 500 newest public rows of each source are scanned. No FTS5 and no migration: the data is small and FTS5 would need triggers that survive table rebuilds. Revisit if a source outgrows the cap.
- Query length 2-80 characters; 10 results per group by default, 20 at most, with the total shown.
- Queries are not stored; the query string of the search endpoint is removed from the server's access log. Reverse-proxy logs are configured on the host.
- The frontend has no component test runner, so frontend behaviour is covered by Playwright.

## Searchable content

Search only public, published information:
- Published news and announcements.
- Public event titles, descriptions, locations and relevant categories.
- Public documents and their descriptions/categories.
- Public FAQ questions and answers once the FAQ feature exists.
- Public BEx/team member names and published profile text, where appropriate.

Do not index private feedback, complaints, account data, drafts, admin-only information, email addresses, private files or moderation state.

## User experience

1. Add a consistent search entry point in the public site header/navigation, with a usable mobile equivalent.
2. Provide a dedicated search results page or a well-defined results overlay. Choose the pattern that fits the existing Next.js app and accessibility model.
3. Group results by content type and show a useful title, short excerpt, category/type and publication/event date where relevant.
4. Every result should link to its existing canonical public page. Do not create duplicate URLs.
5. Support sensible empty, loading, error and no-results states.
6. Provide a clear button to reset the query and preserve the query in the URL so results can be shared/bookmarked.
7. Support keyboard navigation and a visible focus state. Escape should close an overlay if one is used.
8. On mobile, the search control must not crowd or obscure primary navigation.
9. Highlight matching terms only in safely rendered text; do not inject raw HTML.

## Search semantics

- Trim whitespace and normalise case consistently.
- Handle Romanian diacritics thoughtfully so searches with or without diacritics can still find relevant text, without corrupting displayed text.
- Define minimum/maximum query length and reasonable result limits.
- Rank exact title matches above description/body matches; prefer relevant and recent published information without making ranking unpredictable.
- Avoid expensive unbounded scans. Inspect SQLite capabilities and data size before choosing FTS5, indexed LIKE queries or a small unified query layer. Add FTS only if its operational and migration costs are justified.
- Search must use parameterised queries and safe query construction.
- Paginate or cap results and avoid returning full large document bodies unnecessarily.

## Architecture

Prefer a small server-side search service that queries existing models and returns a typed, unified result shape. Keep access rules in the backend. If the current app intentionally serves some public content directly from the frontend, preserve the established architecture while ensuring drafts/private records cannot leak. Add indexes/migrations only where justified by query plans and measurements.

## Testing and acceptance criteria

- Search finds matching published news, events, public documents, FAQs and public profiles.
- Drafts, archived/private content according to existing visibility rules, feedback, complaints and account records never leak.
- Romanian diacritic and non-diacritic queries behave consistently.
- Query length, special characters, empty query, pagination/limits and no-result cases are covered.
- Result links point to existing canonical pages.
- Keyboard, screen-reader, mobile and reduced-motion behavior are verified.
- Add backend query/API tests, frontend component tests and end-to-end tests. Confirm existing local archive/document searches still work.
- Run the full CI suite without deleting or weakening unrelated tests.

## Out of scope

Search engine crawling/SEO rework, private admin search, AI semantic search, indexing external websites, analytics profiles or storing individual students' search histories.

## Implementation guidance for Claude

Inspect existing search utilities and endpoints before designing the unified layer. Document the chosen search strategy and its trade-offs. Keep search privacy-preserving and avoid retaining queries unless a separately approved, privacy-reviewed requirement emerges. Do not merge or deploy.