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
      url: "http://127.0.0.1:3019",
      reuseExistingServer: false,
    },
    {
      command: "npx next start --hostname 127.0.0.1 --port 3010",
      url: "http://127.0.0.1:3010",
      reuseExistingServer: false,
      timeout: 60_000,
      // Server-rendered pages fetch the stub, never a developer's backend.
      env: { BACKEND_URL: "http://127.0.0.1:3019" },
    },
  ],
});
