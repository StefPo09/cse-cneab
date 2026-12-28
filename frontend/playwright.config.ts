import { defineConfig } from "@playwright/test";

// Override the ports when another checkout is running its tests.
const site = `http://127.0.0.1:${process.env.E2E_PORT ?? 3010}`;
const stub = `http://127.0.0.1:${process.env.E2E_STUB_PORT ?? 3011}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: site,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node e2e/stub-backend.mjs",
      url: stub,
      reuseExistingServer: false,
    },
    {
      command: `npx next start --hostname 127.0.0.1 --port ${new URL(site).port}`,
      url: site,
      reuseExistingServer: false,
      timeout: 60_000,
      // Server-rendered pages fetch the stub, never a developer's backend.
      env: { BACKEND_URL: stub },
    },
  ],
});
