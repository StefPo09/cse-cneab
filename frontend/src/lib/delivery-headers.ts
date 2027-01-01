/** `Cache-Control` and security headers set by this app (see reference/asset-delivery.md). */

// Without this Next.js sends prerendered pages with `s-maxage=31536000`, and a
// shared cache would serve HTML that names files the next deploy deletes. The
// copy may be stored, but is checked (ETag) before every use.
const PAGE_CACHE = "public, max-age=0, must-revalidate";

// Pictures in `public/` keep their name when they change, so only for a day.
const PICTURE_CACHE = "public, max-age=86400, stale-while-revalidate=604800";

// The prerendered pages. Pages rendered per request must keep the `no-store`
// Next.js gives them; e2e/asset-delivery.spec.ts fails if a page is missed.
const PRERENDERED_PAGES = [
  "/admin/:path*",
  "/cautare",
  "/confidentialitate",
  "/implica-te",
  "/ip-blocat",
  "/sondaje",
];

const PUBLIC_PICTURES = [
  "/bex-group.jpg",
  "/bex-logo.png",
  "/bex-logo-white.png",
  "/cse-cneab-logo.png",
  "/icon-192.png",
  "/icon-512.png",
];

const cacheControl = (value: string) => [{ key: "Cache-Control", value }];

const headerList = (values: Record<string, string>) =>
  Object.entries(values).map(([key, value]) => ({ key, value }));

// For everything Next.js serves itself. Answers proxied from the API do not get
// these; the API sets its own (app/core/cache_policy.py).
const ALWAYS = headerList({
  "X-Content-Type-Options": "nosniff",
  // Same origin, not DENY: the documents page previews uploaded PDFs in a frame.
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
});

// Never for /api: Chrome's PDF viewer does not work under a content security
// policy, and the API sets its own on other uploads. Scripts are not restricted:
// that needs a nonce in every page, which prerendered pages cannot have.
const PAGES_ONLY = headerList({
  "Content-Security-Policy":
    "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
});

export const deliveryHeaders = [
  { source: "/:path*", headers: ALWAYS },
  { source: "/((?!api/).*)", headers: PAGES_ONLY },
  ...PRERENDERED_PAGES.map((source) => ({ source, headers: cacheControl(PAGE_CACHE) })),
  ...PUBLIC_PICTURES.map((source) => ({ source, headers: cacheControl(PICTURE_CACHE) })),
];
