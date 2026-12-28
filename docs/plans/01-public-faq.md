# Plan 1 — Public FAQ

## Purpose

Add a clear, student-facing FAQ that answers recurring questions about the Consiliul Școlar al Elevilor (CȘE) at Colegiul Național Economic „Andrei Bârseanu” (CNEAB). The website should help a student understand the council without needing to contact a BEx member for basic information.

This is a public information feature, not an internal BEx knowledge base.

## Repository-aware starting point

Before implementation, inspect the current public pages, homepage content, navigation, shared UI components, API conventions, database models, admin permissions and tests. The homepage already explains the council's mission, vision, values and principles; do not copy that content into a second long-form page. The project already has authenticated content administration, so reuse its established patterns.

## Scope and requirements

1. Add a public FAQ page, linked from the main navigation and an appropriate homepage section.
2. Organise questions into understandable categories, for example:
   - About CȘE and student representation.
   - The BEx and its responsibilities.
   - Events and participation.
   - Suggestions, feedback and complaints.
   - Elections and getting involved.
   - Documents and official information.
3. Each answer must be concise, accurate, written in accessible Romanian, and understandable without institutional jargon.
4. Support a searchable/filterable question list if the content volume warrants it. Search should match both question titles and answer text.
5. Use accessible disclosure/accordion controls: keyboard operable, clear expanded state, meaningful heading structure, and no content available only on hover.
6. Include a helpful empty state when a search has no matches, with a way to clear the query.
7. Provide a clear route to the existing feedback or contact channels when an answer does not resolve a student's question.

## Administration

- Add FAQ management to the existing admin content workflow, reusing current authentication, role checks, form patterns, validation, notifications and error handling.
- Support create, edit, publish/unpublish, reorder and archive/delete according to existing content lifecycle conventions.
- Each entry should have a question, answer, category, display order, publication state and timestamps. Add slug only if individual FAQ URLs are genuinely useful.
- Validate and sanitise rich text/links consistently with existing content. Do not introduce arbitrary HTML execution.
- Avoid building a new general CMS or a separate account system.

## Data and API design

Inspect existing schemas and models first. Add the smallest coherent FAQ model and migration only if there is no suitable reusable content abstraction. Define public read endpoints that return published FAQs only, and protected write endpoints that enforce the same server-side authorisation standards as existing admin endpoints. Never rely on frontend hiding as access control.

## Editorial and privacy rules

- Seed or propose questions only when answers can be verified against the council's actual rules and current school procedures.
- Do not invent election rules, eligibility, deadlines, contact details or promises.
- Avoid publishing personal contact information unless explicitly approved for public use.
- Make it possible to correct outdated answers quickly; show an updated date when useful.

## Testing and acceptance criteria

- Public visitors can browse all published FAQs without logging in.
- Draft/unpublished entries never appear publicly or in public search.
- Authorised administrators can create, edit, reorder, publish and archive entries.
- Unauthorised API requests are rejected even when sent directly.
- Search, categories, empty state, mobile layout and keyboard/screen-reader interactions work.
- Add backend/API, frontend component/page, permission and end-to-end regression tests using the repository's existing conventions.
- Existing CI checks pass; do not weaken or remove existing tests.

## Out of scope

Student accounts, private discussion threads, AI-generated answers, chatbot functionality, internal BEx documentation and a general-purpose CMS.

## Implementation guidance for Claude

First map the existing architecture and identify exact files to change. Present any assumptions about council procedures for human confirmation rather than inventing answers. Implement this plan as an isolated feature, update documentation, run relevant tests and the full CI-equivalent checks, and report changed files, migration/operational steps and test results. Do not merge or deploy.