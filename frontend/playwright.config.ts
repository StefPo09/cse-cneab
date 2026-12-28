import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3010",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node e2e/stub-backend.mjs",
      url: "http://127.0.0.1:3011/__stub",
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: "npx next start --hostname 127.0.0.1 --port 3010",
      url: "http://127.0.0.1:3010",
      // Only the server's own requests go to the stub; the /api/v1 rewrite
      // keeps the address it was built with.
      env: { BACKEND_URL: "http://127.0.0.1:3011" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
