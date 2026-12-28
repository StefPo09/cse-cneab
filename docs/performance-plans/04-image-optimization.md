# Plan 04 — Image delivery and optimization

## Goal
Reduce image transfer size and improve loading performance, particularly on mobile connections, without reducing visual quality or accessibility.

## Repository findings
The team grid and article cards use Next.js `Image` with `unoptimized`. The current components already provide responsive `sizes` information, which should be retained and verified. Remote image sources and their trust boundaries need to be reviewed before enabling optimization.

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
- Approved remote image hosts render through the optimizer.
- Unapproved hosts are rejected.
- Team portraits and article covers render at correct sizes.
- Responsive layouts do not create horizontal overflow.
- Image loading does not introduce layout shifts.
- LCP image is not incorrectly lazy-loaded.
- Build and deployment smoke tests verify image optimization works in the actual hosting environment.

## Acceptance criteria
- Representative images transfer fewer bytes at common viewport sizes.
- Visual quality remains acceptable.
- No arbitrary remote image proxy is introduced.
- Image accessibility and layout stability are preserved.

## Out of scope
- Building a new media library or upload platform.
- Changing the site's visual identity.
- Reprocessing every historical image unless measurements justify it.
