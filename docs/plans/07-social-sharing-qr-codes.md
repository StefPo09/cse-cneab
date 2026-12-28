# Plan 7 — Social sharing, link previews and event QR codes

## Purpose

Help students and the council distribute official announcements and event information through existing social channels and physical school posters. The website remains the canonical source of information; social platforms are distribution channels, not a replacement for the site.

## Existing functionality to preserve

Individual news articles already generate Open Graph metadata for link previews. Event pages and other public routes should be inspected for equivalent metadata. Reuse canonical URLs, the current brand system and existing shareable content.

## Share actions

1. Add a small, accessible share action to public news/announcement and event detail pages.
2. Provide native Web Share API support where available, with a simple fallback.
3. Include copy-link functionality with clear success/failure feedback.
4. Offer a WhatsApp share link only as a user-initiated action; do not automatically send messages, access contacts or collect sharing data.
5. Ensure share text uses the actual title and canonical URL, not a hardcoded generic message.
6. Do not add a large row of unnecessary social icons to every card. Keep actions unobtrusive and consistent.

## Link previews and metadata

- Verify Open Graph and Twitter/X card metadata on news and event detail pages.
- Provide a meaningful title, description, canonical URL and approved preview image.
- Add appropriate metadata for FAQ or other public detail pages only where useful.
- Ensure image URLs are absolute HTTPS URLs and meet platform preview requirements.
- Avoid exposing draft content through metadata, sitemap or preview endpoints.
- Use a safe fallback preview image based on the official CȘE CNEAB identity when no content image exists; do not invent or generate a new official logo.
- Verify metadata in rendered HTML, not only in client-side state, because social crawlers may not execute client JavaScript.

## QR codes

- Add an optional QR-code generation action for an event detail page in the admin editor or event detail tools.
- QR codes should encode only the canonical public URL; do not encode personal data, private tokens, internal IDs that grant access or registration data.
- Allow download/print-friendly output with a quiet zone and sufficient contrast.
- Include a short human-readable URL alongside the QR code in printable layouts.
- Make it clear that the QR code points to the official event information page and may become outdated if the URL changes.
- If the project has no QR library, evaluate a small maintained dependency and document its bundle/security impact. Prefer generating QR codes locally without sending URLs to an unrelated third-party service.

## Analytics and privacy

Do not add per-student tracking, contact imports, automatic posting, social account integrations or third-party tracking pixels. Basic aggregate counts are not required for this plan. If link analytics are proposed later, require a separate privacy review and clear retention policy.

## Testing and acceptance criteria

- Share actions use correct title and canonical URL.
- Copy-link success and failure states are accessible and tested.
- Native share fallback works when Web Share API is unavailable.
- Open Graph metadata is present in server-rendered output for public article/event pages.
- Drafts and private records cannot be shared through public metadata.
- QR codes decode to the exact canonical public URL and contain no extra personal data.
- QR output is readable at intended print sizes and includes a human-readable URL.
- Test on mobile and desktop, including keyboard accessibility.
- Add unit/component/end-to-end tests and run all existing CI checks.

## Out of scope

Automatic social publishing, social media account management, follower analytics, tracking pixels, contact-book access, bulk messaging, public user-generated QR codes and paid social integrations.

## Implementation guidance for Claude

Inspect current metadata generation and canonical URL handling first. Keep social sharing user-initiated and privacy-preserving. Verify generated QR codes with a decoder in tests. Do not merge or deploy.

## Adjustments after inspecting the code (December 2026)

- There is no FAQ or announcement page on `main`; sharing covers news, results (`/rezultate`, same article component) and events.
- Event and article pages already had Open Graph tags; missing were the fallback image, HTTPS enforcement, `og:url` and the site name (a page's `openGraph` replaces the layout's).
- The fallback preview image is the existing official logo, with a small (`summary`) Twitter card.
- Drafts are already refused by the API and covered by backend tests; no backend change is needed.
- QR codes go in the admin Events list, only for published events, using `qrcode-generator` (MIT, no dependencies), with `jsqr` to decode them in tests.
- Server-rendered metadata is tested against a stub backend, because `page.route` cannot intercept server-side fetches.
