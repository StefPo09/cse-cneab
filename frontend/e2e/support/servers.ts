/** Ports and addresses of the servers Playwright starts (see playwright.config.ts). */
// Set E2E_PORT to run beside another checkout that holds the default ports.
export const SITE_PORT = Number(process.env.E2E_PORT ?? 3010);
export const STUB_PORT = SITE_PORT + 3;
export const SSR_PORT = SITE_PORT + 4;
/** Nothing listens here, so the main server renders without data. */
export const NO_BACKEND_URL = `http://127.0.0.1:${SITE_PORT + 9}`;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
export const SSR_URL = `http://127.0.0.1:${SSR_PORT}`;
