# Plan 04 — Image delivery and optimization

## Goal
Reduce image transfer size and improve loading performance, particularly on mobile connections, without reducing visual quality or accessibility.

## Repository findings (verified on Next.js 16.2)
- Team portraits, article and event covers and document previews use `next/image` with `unoptimized`. The local logos and the homepage hero are already optimized.
- The only allowlisted remote source is `https://cneab.ro/wp/wp-content/uploads/**`.
- Cover, photo and document URLs are free text entered by staff. Removing `unoptimized` everywhere would break every image hosted elsewhere (the optimizer answers 400), so the decision must be made per URL.
- The optimizer follows redirects without re-checking the allowlist, and accepts any local path unless `localPatterns` is set (including rewritten `/api/*` paths).
- `priority` is deprecated in Next.js 16 in favour of `loading="eager"`, `fetchPriority` and `preload`.
- The team grid (5 columns) and post cards (3 columns in the archives) declare larger `sizes` than they render.
- There is no upload functionality, so there is no upload validation to add.

## Decisions
- One module lists the approved sources; `next.config.ts` and the components both read it.
- Approved images go through the optimizer. Other URLs keep loading directly from their source, as before.
- Remote: HTTPS, the school's uploads folder, no port or query string. Local: top-level PNG files only. No SVG, no redirects, 10 MB source limit, widths up to 2048, AVIF then WebP, bounded disk cache.
- Tests use no backend and no third-party network. The real remote fetch is checked after deployment by the smoke script.

## Scope
1. Inventory all public image sources and image components.
2. Review remote image host configuration and upload/storage behavior.
3. Enable Next.js image optimization for approved sources where supported.
4. Use responsive sizes and modern formats where supported by the deployment platform.
5. Ensure below-the-fold images load lazily and above-the-fold imagery is prioritized appropriately.
6. Prevent layout shifts and preserve meaningful alternative text.

## Implementation guidance
- Configure only trusted image hostnames or narrowly scoped remote patterns.
- Do not allow arbitrary remote hosts or user-controlled image URLs to become an unrestricted server-side image proxy.
- Remove `unoptimized` only after confirming the deployment supports the optimizer and approved sources.
- Preserve explicit aspect ratios or dimensions.
- Use appropriate `sizes` values based on actual rendered layout breakpoints.
- Avoid lazy-loading the main above-the-fold hero image when it is the LCP element.
- Use lazy loading for images lower on the page.
- Prefer AVIF/WebP negotiation where supported, with safe browser fallbacks.
- Set sensible quality and size limits; do not upscale small source images.
- Ensure uploaded images are validated, size-limited and stored safely. Do not expand upload functionality as part of this plan unless a separate requirement exists.
- Keep informative alt text and decorative-image handling correct.

## Tests
- The allowlist helper and Next's own matcher agree on approved and rejected URLs.
- The running optimizer returns AVIF/WebP/PNG by `Accept` and rejects unapproved hosts, paths, widths and qualities.
- Approved images render through the optimizer; others load directly.
- Team portraits and post covers request widths matching their rendered size.
- No horizontal overflow on a phone and no layout shift while images load.
- Above-the-fold images are not lazy-loaded.
- The deployment smoke script checks the optimizer on the real host.

## Acceptance criteria
- Representative images transfer fewer bytes at common viewport sizes.
- Visual quality remains acceptable.
- No arbitrary remote image proxy is introduced.
- Image accessibility and layout stability are preserved.

## Out of scope
- Building a new media library or upload platform.
- Changing the site's visual identity.
- Reprocessing every historical image unless measurements justify it.
