/** `Cache-Control` set by this app (see reference/asset-delivery.md). */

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

export const deliveryHeaders = [
  ...PRERENDERED_PAGES.map((source) => ({ source, headers: cacheControl(PAGE_CACHE) })),
  ...PUBLIC_PICTURES.map((source) => ({ source, headers: cacheControl(PICTURE_CACHE) })),
];
