# Plan 12 — Production static asset delivery

## Goal
Reduce the time and bandwidth required to deliver JavaScript, CSS, fonts, icons and other static assets by validating the production hosting and HTTP delivery configuration.

## Repository context
The frontend is a Next.js application. Next.js generates versioned build assets, and the repository already has a separate image optimization plan and a font loading audit plan. This plan focuses on the production delivery path: compression, cache headers, protocol support, connection reuse and deployment correctness.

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
