import { defineConfig } from "@playwright/test";

import {
  NO_BACKEND_URL,
  SITE_PORT,
  SSR_PORT,
  STUB_PORT,
  STUB_URL,
} from "./e2e/support/servers";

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
    // Without a backend: the browser loads the data, and tests stub it there.
    nextServer(SITE_PORT, NO_BACKEND_URL),
    // With a stub backend: for what the server renders.
    {
      command: `node e2e/support/stub-backend.mjs ${STUB_PORT}`,
      url: `${STUB_URL}/__requests`,
      reuseExistingServer: false,
    },
    nextServer(SSR_PORT, STUB_URL),
  ],
});
