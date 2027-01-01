import { expect, test } from "@playwright/test";

for (const missing of [true, false]) {
  test(`an administrator ${missing ? "without" : "with"} a second step ${missing ? "is" : "is not"} reminded`, async ({ page }) => {
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      const body = path.endsWith("/auth/me")
        ? { username: "admin", display_name: "Admin", role: "admin", member_id: null, second_step_missing: missing }
        : [];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto("/admin#conturi");

    await expect(page.getByRole("heading", { name: "Conturi", exact: true })).toBeVisible();
    const reminder = page.getByRole("note").filter({ hasText: "protejat doar de parolă" });
    await expect(reminder).toHaveCount(missing ? 1 : 0);
  });
}
