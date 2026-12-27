import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const transparentGif = Buffer.from(
  "R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
  "base64",
);

async function stubPublicRequests(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    }),
  );
  await page.route("**/_next/image**", (route) =>
    route.fulfill({ status: 200, contentType: "image/gif", body: transparentGif }),
  );
}

test("homepage keeps the idea and complaint forms separate", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");

  await expect(page).toHaveTitle("Consiliul Elevilor CNEAB");
  await expect(page.locator("#trimite-idee")).toContainText("Cutia cu idei");
  await expect(
    page.locator("#trimite-idee").locator('textarea[name="message"]'),
  ).toHaveAttribute("required", "");
  await expect(page.locator("#trimite-sesizare")).toContainText("Sesizare");
  await expect(
    page.locator("#trimite-sesizare").locator('input[name="name"]'),
  ).toHaveAttribute("required", "");
  await expect(
    page.getByRole("link", { name: /Trimite o sesizare/ }).first(),
  ).toHaveAttribute("href", "#trimite-sesizare");
});

test("theme choice can be changed and persists across page loads", async ({
  page,
}) => {
  await stubPublicRequests(page);
  await page.goto("/");

  const selector = page.getByRole("button", {
    name: "Temă de afișare: Sistem",
  });
  await selector.click();
  const themeOptions = page.getByRole("menu", { name: "Alege tema" });
  const systemOption = themeOptions.getByRole("menuitemradio", {
    name: "Sistem",
  });
  await expect(themeOptions).toBeVisible();
  await expect(systemOption).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    themeOptions.getByRole("menuitemradio", { name: "Luminoasă" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(themeOptions).not.toBeVisible();
  await expect(selector).toBeFocused();

  await selector.click();
  await themeOptions.getByRole("menuitemradio", { name: "Întunecată" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(17, 26, 34)",
  );

  await page.reload();
  const darkThemeSelector = page.getByRole("button", {
    name: "Temă de afișare: Întunecată",
  });
  await expect(darkThemeSelector).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await darkThemeSelector.click();
  await page
    .getByRole("menu", { name: "Alege tema" })
    .getByRole("menuitemradio", { name: "Sistem" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(17, 26, 34)",
  );

  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
});

test("mobile menu opens and exposes public navigation", async ({ page }) => {
  await stubPublicRequests(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");

  const mobileNavigation = page.locator('nav[aria-label="Navigare mobilă"]');
  const menu = page.locator("details").filter({ has: mobileNavigation });
  await expect(mobileNavigation).not.toBeVisible();
  await menu.locator("summary").click();
  await expect(mobileNavigation).toBeVisible();
  await expect(
    mobileNavigation.getByRole("link", { name: "Evenimente" }),
  ).toHaveAttribute("href", "/evenimente");
});

test("desktop header keeps its navigation and actions on one row", async ({
  page,
}) => {
  await stubPublicRequests(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");

  const header = page.locator(".site-header");
  const navigation = header.getByRole("navigation", {
    name: "Navigare principală",
  });
  const topRow = [
    header.getByRole("link", { name: "CȘE CNEAB - Acasă" }),
    navigation,
    header.getByRole("link", { name: "Trimite o idee" }),
    header.getByRole("link", { name: "Trimite o sesizare" }),
  ];
  const topCoordinates = await Promise.all(
    topRow.map(async (element) => (await element.boundingBox())?.y ?? 0),
  );
  expect(Math.max(...topCoordinates) - Math.min(...topCoordinates)).toBeLessThan(
    12,
  );

  await navigation.getByText("Mai multe").click();
  await expect(navigation.getByRole("link", { name: "Sondaje" })).toBeVisible();
});

test("public pages and PWA resources are served", async ({ page, request }) => {
  await stubPublicRequests(page);

  for (const path of [
    "/noutati",
    "/rezultate",
    "/evenimente",
    "/echipa",
    "/sondaje",
    "/documente",
    "/admin/login",
    "/manifest.webmanifest",
    "/robots.txt",
    "/sw.js",
    "/offline.html",
    "/icon-192.png",
    "/icon-512.png",
  ]) {
    const response = await request.get(path);
    expect(response.ok(), `${path} should be available`).toBeTruthy();
  }

  const manifestResponse = await request.get("/manifest.webmanifest");
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe("Consiliul Elevilor CNEAB");
  expect(manifest.short_name).toBe("Consiliul Elevilor");
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons).toHaveLength(2);

  await page.goto("/evenimente");
  await expect(page).toHaveTitle("Evenimente | Consiliul Elevilor CNEAB");
  await page.goto("/offline.html");
  await expect(page).toHaveTitle("Ești offline | Consiliul Elevilor CNEAB");
});

test("admin login reports rejected credentials accessibly", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Autentificare respinsă pentru test." }),
    }),
  );
  await page.goto("/admin/login");
  await expect(page).toHaveTitle("Autentificare | Consiliul Elevilor CNEAB");

  await page.getByLabel("Nume de utilizator").fill("invalid-user");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText(
    "Autentificare respinsă pentru test.",
  );
});

test("keyboard navigation shows a visible focus indicator", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");
  await page.keyboard.press("Tab");

  const outlineWidth = await page.evaluate(() => {
    const activeElement = document.activeElement;
    return activeElement instanceof HTMLElement
      ? Number.parseFloat(getComputedStyle(activeElement).outlineWidth)
      : 0;
  });
  expect(outlineWidth).toBeGreaterThanOrEqual(2);
});

test("reduced-motion preference suppresses site transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubPublicRequests(page);
  await page.goto("/");

  const longestTransition = await page
    .locator("#trimite-idee button")
    .evaluate((button) => {
      const durations = getComputedStyle(button).transitionDuration
        .split(",")
        .map((duration) => {
          const value = Number.parseFloat(duration);
          return duration.trim().endsWith("ms") ? value : value * 1000;
        });
      return Math.max(...durations);
    });
  expect(longestTransition).toBeLessThanOrEqual(1);
});
