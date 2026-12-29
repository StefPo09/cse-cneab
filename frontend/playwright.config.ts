import { defineConfig } from "@playwright/test";

import {
  CACHE_PORT,
  CACHE_STUB_PORT,
  CACHE_STUB_URL,
  DETAIL_STUB_URL,
  SITE_PORT,
  SSR_PORT,
  STUB_PORT,
  STUB_URL,
} from "./e2e/support/servers";

// Server-rendered pages fetch a stub, never a developer's backend.
const nextServer = (port: number, backendUrl: string) => ({
  command: `npx next start --hostname 127.0.0.1 --port ${port}`,
  // A static file, so waiting for the server does not call the backend.
  url: `http://127.0.0.1:${port}/robots.txt`,
  env: { ...(process.env as Record<string, string>), BACKEND_URL: backendUrl },
  reuseExistingServer: false,
  timeout: 60_000,
});

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${SITE_PORT}`,
    trace: "retain-on-failure",
  },
  webServer: [
    // Lists are loaded by the browser, where tests stub them with `page.route`.
    {
      command: "node e2e/stub-backend.mjs",
      url: DETAIL_STUB_URL,
      reuseExistingServer: false,
    },
    nextServer(SITE_PORT, DETAIL_STUB_URL),
    // With data for the lists too: for what the server renders.
    {
      command: `node e2e/support/stub-public-data.mjs ${STUB_PORT}`,
      url: `${STUB_URL}/__requests`,
      reuseExistingServer: false,
    },
    nextServer(SSR_PORT, STUB_URL),
    // Answers that tests change, to see what the server keeps.
    {
      command: `node e2e/support/stub-cache-data.mjs ${CACHE_STUB_PORT}`,
      url: CACHE_STUB_URL,
      reuseExistingServer: false,
    },
    nextServer(CACHE_PORT, CACHE_STUB_URL),
  ],
});
