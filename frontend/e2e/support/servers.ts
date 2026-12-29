/** Addresses of the servers Playwright starts (see playwright.config.ts). */
// Override the ports when another checkout is running its tests.
export const SITE_PORT = Number(process.env.E2E_PORT ?? 3010);
/** Behind the main server: detail pages only (`e2e/stub-backend.mjs`). */
export const DETAIL_STUB_PORT = Number(process.env.E2E_STUB_PORT ?? 3011);
export const STUB_PORT = SITE_PORT + 3;
export const SSR_PORT = SITE_PORT + 4;
/** The caching tests change their stub's answers, so they have their own pair. */
export const CACHE_STUB_PORT = SITE_PORT + 5;
export const CACHE_PORT = SITE_PORT + 6;
export const DETAIL_STUB_URL = `http://127.0.0.1:${DETAIL_STUB_PORT}`;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
export const SSR_URL = `http://127.0.0.1:${SSR_PORT}`;
export const CACHE_STUB_URL = `http://127.0.0.1:${CACHE_STUB_PORT}`;
export const CACHE_URL = `http://127.0.0.1:${CACHE_PORT}`;
