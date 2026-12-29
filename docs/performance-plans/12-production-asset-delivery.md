# Plan 12 — Production static asset delivery

## Goal
Reduce the time and bandwidth required to deliver JavaScript, CSS, fonts, icons and other static assets by validating the production hosting and HTTP delivery configuration.

## Repository context
The frontend is a Next.js application. Next.js generates versioned build assets, and the repository already has a separate image optimization plan and a font loading audit plan. This plan focuses on the production delivery path: compression, cache headers, protocol support, connection reuse and deployment correctness.

## Findings (production inspected on 2026-12-29)

Already correct, keep and guard with tests:
- nginx in front of `next start`; HTTP/2 and TLS 1.3 negotiated; HSTS present; `http` redirects to `https` in one hop.
- `/_next/static/*` is `public, max-age=31536000, immutable`; a missing asset and a source map answer 404 without it.
- JavaScript, CSS, HTML, SVG and larger JSON are gzipped once (by Next.js) with `Vary: Accept-Encoding`; fonts and PNG are not recompressed.
- The API is `no-store` for anonymous requests without a browser cookie and for `/auth/me`.
- The Next.js rewrite proxy reuses its connections to the backend.
- A section of the admin panel whose chunk is gone after a deploy offers a reload (`SectionBoundary`, tested in `e2e/dynamic-loading.spec.ts`).

To change in the repository:
- Static pages are sent with `s-maxage=31536000`: a shared cache would keep HTML pointing at deleted chunks for a year. Send `public, max-age=0, must-revalidate`.
- Pictures in `public/` are revalidated on every visit; allow one day.
- `next start` closes idle connections after 5 s, sooner than nginx's upstream default (60 s); raise it to 65 s.
- `X-Powered-By` is sent for nothing.
- The deployment smoke check still requests the removed `/manifest.webmanifest` and checks no headers.

For the host (documented, not changed from the repository):
- Brotli is not offered; it belongs to nginx and needs the `ngx_brotli` module.
- The documented nginx block sends `Connection: close` upstream; reuse needs an `upstream` block with `keepalive`.
- There is no staging environment in the repository; host changes are validated with the smoke check.

## Scope
1. Inspect actual production response headers for representative static assets and HTML documents.
2. Verify compression for text-based assets.
3. Verify immutable caching for content-hashed assets and conservative caching for mutable entry points.
4. Check HTTP protocol negotiation and connection reuse supported by the hosting stack.
5. Review frontend-to-backend proxy behavior and avoid unnecessary hops.
6. Add deployment smoke checks that validate the expected headers without hardcoding assumptions about a particular hosting provider.
7. Document configuration ownership across CDN, reverse proxy, Next.js and backend.

## Implementation guidance

### Compression
- Check whether Brotli is negotiated for supported clients and whether Gzip is available as a fallback.
- Verify compressed responses are actually smaller for JavaScript, CSS, JSON and SVG where applicable.
- Avoid double compression between the CDN, reverse proxy and application server.
- Do not compress already-compressed formats such as JPEG, PNG, AVIF, WebP, WOFF2 or ZIP.

### Caching
- Use long-lived immutable caching for Next.js content-hashed static assets whose URLs change when content changes.
- Use appropriate shorter or revalidation-based caching for HTML, manifests, service-worker files and other mutable resources.
- Ensure deployment invalidation and asset versioning prevent old HTML from referencing deleted assets.
- Never apply public immutable caching to authenticated API responses, account data, session endpoints or personalized content.
- Verify error responses do not accidentally receive successful-content cache headers.

### Protocol and connections
- Check whether HTTP/2 or HTTP/3 is supported by the actual edge/hosting provider; enable only where supported and beneficial.
- Verify keep-alive and upstream connection reuse between the reverse proxy and backend.
- Avoid adding extra proxy layers or redirects without a clear reason.
- Keep TLS and security headers correct while optimizing delivery.

### Operational safety
- Identify which layer owns each header so configuration does not conflict.
- Test in staging before production.
- Do not assume a CDN exists or introduce one solely to satisfy this plan.
- Keep source maps and internal build artifacts private unless there is an explicit safe publishing policy.

## Tests
- Inspect production-like responses for JavaScript, CSS, fonts, images, HTML and API resources.
- Confirm expected Content-Encoding negotiation and valid Vary behavior.
- Confirm immutable caching only applies to versioned assets.
- Confirm HTML and mutable manifests can update promptly after deployment.
- Confirm private/authenticated API responses are not publicly cacheable.
- Confirm no stale asset references after a new build is deployed.
- Confirm frontend/backend requests do not gain unnecessary redirects or proxy hops.
- Existing build, deployment and security smoke checks pass.

## Acceptance criteria
- Static assets use appropriate compression and cache headers in the real deployment environment.
- Repeat visits can reuse safe versioned assets.
- New deployments do not leave clients with broken or stale asset references.
- Authenticated data remains private and uncached publicly.
- Any hosting-specific change is documented and validated in staging.

## Out of scope
- Purchasing or introducing a CDN without evidence.
- Changing image formats or font subsets; covered by their dedicated plans.
- Weakening TLS, content security or privacy controls for marginal speed gains.
- Applying one cache policy to every response.
