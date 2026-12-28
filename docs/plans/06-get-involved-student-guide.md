# Plan 6 — “Get involved” student guide

## Purpose

Give students a practical, welcoming explanation of how they can participate in CȘE CNEAB and make their voices heard. The page should connect the council's existing mission and public feedback channels to clear next steps.

## Existing functionality to preserve

The homepage already presents the council's mission, vision, values and principles. The public site already provides a feedback/suggestion box and a separate complaint form, and the team page presents BEx members and profiles. This plan should connect and explain those existing features, not duplicate them or introduce another submission system.

## Student-facing content

Create a dedicated public page (Romanian-first) that explains, in plain language:

1. What student representation means at CNEAB and what CȘE can and cannot do.
2. How students can raise an idea or suggestion using the existing public feedback feature.
3. When a concern belongs in the existing complaint/complaint-reporting channel and what information is required there.
4. How students can find and contact their class representative, but only where the current site has approved, accurate information.
5. How students can participate in events, projects, volunteering and opportunities announced by the council.
6. Where official information about elections, roles and eligibility can be found. Do not invent election dates, eligibility criteria or procedures.
7. How to follow announcements and find upcoming events.
8. What happens after a suggestion is submitted, using only verified descriptions of the existing process. Do not promise a response time unless one is formally adopted.

## User experience

- Make the page discoverable from the main navigation and homepage.
- Use clear sections and action links to existing pages/forms.
- Provide concise step-by-step explanations and avoid long institutional prose.
- Include a short “Not sure where to start?” section directing students to the most appropriate existing channel.
- Design for mobile-first use and readable content.
- Use real approved contact details only; do not invent social accounts, email addresses or named contacts.
- Keep calls to action descriptive and accessible, not generic “click here” links.

## Editorial governance

Content about representation, elections, eligibility, student rights, complaint handling and school procedures must be checked against current official rules and approved by the appropriate council/school authority before publication. Flag unverified statements for human review. Keep wording neutral and inclusive; do not imply that participation is compulsory or that every submission will be adopted.

## Administration

Prefer manageable page content using the project's existing content/admin approach. If a static page is the simplest reliable fit, keep it in the codebase and document who updates it. If content must be editable by admins, reuse existing content-management patterns with server-side permissions and a safe structured schema. Do not build a page-builder.

## Privacy and safeguarding

Do not expose private student contact details, class lists, complaint content or feedback submissions. Link to existing forms rather than displaying submitted content. Explain what information a form asks for and link to the existing privacy notice where appropriate.

## Testing and acceptance criteria

- Page is publicly accessible and linked from the main navigation/homepage.
- All action links point to existing, correct public routes.
- No unsupported policy, contact or response-time claims appear.
- Content is readable on common mobile and desktop sizes.
- Keyboard navigation, headings, link names, contrast and screen-reader semantics are verified.
- The page does not reveal private feedback, complaint or account information.
- Add tests for route rendering, links and any editable content API; run full CI.

## Out of scope

Student accounts, a social network, private chat, public student directory, election/voting system, new complaint-management workflow or promises of guaranteed outcomes.

## Implementation guidance for Claude

First inspect the actual feedback, complaint, team and privacy pages and quote their verified behavior in the draft content. Keep any policy questions as explicit review notes for the owner instead of guessing. Do not merge or deploy.
## Verified against the code (2026-12-28)

- Route: `/implica-te`, a static page in the codebase (no admin editing, no API).
- Idea form (`/#trimite-idee`): category and message required; name and e-mail optional; no phone. Without contact details nobody can answer.
- Complaint form (`/#trimite-sesizare`): name, message and at least one of e-mail or phone.
- After sending: the message is saved, staff (admin, president, vice-presidents, secretary) are notified in the panel and by e-mail, complaints are marked important, staff can update a status. The sender gets no e-mail and cannot follow the status on the site. No response time exists.
- Class representatives: the site publishes no list and no contacts, so the page says so.
- BEx profiles may show contact details that the member added publicly.
- Elections, roles and eligibility: no approved information exists on the site. The page points to `/documente`, `/noutati` and `/echipa` and states no dates, criteria or procedures.
- Deliverables besides the page: links from the navigation, homepage and sitemap, browser tests, and `docs/get-involved-page.md` (who updates the page, what still needs approval).
