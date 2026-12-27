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

test("app stays in light mode and exposes no theme switcher", async ({ page }) => {
  await stubPublicRequests(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    window.localStorage.setItem("cneab-theme", "dark");
  });
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: /Temă de afișare/ })).toHaveCount(0);
  await expect(page.getByRole("menu", { name: "Alege tema" })).toHaveCount(0);
  await expect(page.locator("main")).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("main")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("approved brand palette stays identical across the whole app", async ({ page }) => {
  await stubPublicRequests(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    window.localStorage.setItem("cneab-theme", "dark");
  });

  for (const path of [
    "/",
    "/noutati",
    "/rezultate",
    "/evenimente",
    "/echipa",
    "/sondaje",
    "/documente",
    "/admin/login",
  ]) {
    await page.goto(path);
    await expect(page.locator("html"), path).toHaveAttribute("data-theme", "light");
    await expect(
      page.getByRole("button", { name: /Temă de afișare/ }),
      path,
    ).toHaveCount(0);

    const tokens = await page.locator("html").evaluate(() => {
      const probe = document.createElement("span");
      probe.style.cssText =
        "color: var(--theme-brand-navy); background-color: var(--theme-bg-page); border: 1px solid var(--theme-brand-gold)";
      document.body.appendChild(probe);
      const styles = getComputedStyle(probe);
      const result = {
        page: styles.backgroundColor,
        navy: styles.color,
        gold: styles.borderTopColor,
      };
      probe.remove();
      return result;
    });
    expect(tokens, path).toEqual({
      page: "rgb(255, 255, 255)",
      navy: "rgb(2, 3, 122)",
      gold: "rgb(255, 204, 0)",
    });
  }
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
    "/robots.txt",
    "/sw.js",
    "/offline.html",
    "/icon-192.png",
    "/icon-512.png",
  ]) {
    const response = await request.get(path);
    expect(response.ok(), `${path} should be available`).toBeTruthy();
  }

  const guestManifestResponse = await request.get("/pwa/manifest");
  expect(guestManifestResponse.status()).toBe(404);
  expect(guestManifestResponse.headers()["cache-control"]).toContain("no-store");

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

test("admin panel navigation matches each staff role", async ({ page }) => {
  const roleCases = [
    {
      role: "admin",
      events: true,
      presentation: true,
      siteContent: true,
      pollsShortcut: false,
    },
    {
      role: "president",
      events: true,
      presentation: true,
      siteContent: false,
      pollsShortcut: true,
    },
    {
      role: "vice_president",
      events: false,
      presentation: false,
      siteContent: false,
      pollsShortcut: true,
    },
    {
      role: "secretary",
      events: true,
      presentation: false,
      siteContent: false,
      pollsShortcut: true,
    },
  ] as const;

  for (const roleCase of roleCases) {
    await page.unrouteAll();
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.includes("/auth/me")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            username: `ci-${roleCase.role}`,
            display_name: "Membru CI",
            role: roleCase.role,
            member_id: null,
          }),
        });
        return;
      }
      if (path.endsWith("/team-presentation")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            title: "Consiliul Elevilor",
            description: "Prezentare de test.",
            updated_at: "2026-01-01T00:00:00Z",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    });

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Panoul de administrare" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const panelPalette = await page.locator("html").evaluate(() => {
      const probe = document.createElement("span");
      probe.style.cssText =
        "color: var(--theme-brand-navy); background-color: var(--theme-bg-page); border: 1px solid var(--theme-brand-gold)";
      document.body.appendChild(probe);
      const styles = getComputedStyle(probe);
      const result = {
        page: styles.backgroundColor,
        navy: styles.color,
        gold: styles.borderTopColor,
      };
      probe.remove();
      return result;
    });
    expect(panelPalette).toEqual({
      page: "rgb(255, 255, 255)",
      navy: "rgb(2, 3, 122)",
      gold: "rgb(255, 204, 0)",
    });

    const navigation = page.locator("aside nav");
    await expect(navigation.getByRole("link", { name: "Notificări" })).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Sesizări" })).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Cutia cu idei" })).toBeVisible();

    await expect(navigation.getByRole("link", { name: "Evenimente" })).toHaveCount(
      roleCase.events ? 1 : 0,
    );
    await expect(
      navigation.getByRole("link", { name: "Prezentarea BEx" }),
    ).toHaveCount(roleCase.presentation ? 1 : 0);
    await expect(
      navigation.getByRole("link", { name: "Conținut site" }),
    ).toHaveCount(roleCase.siteContent ? 1 : 0);
    await expect(navigation.getByRole("link", { name: "Sondaje" })).toHaveCount(
      roleCase.pollsShortcut ? 1 : 0,
    );
  }
});

test("fifth failed-window login attempt redirects immediately to the block notice", async ({ page }) => {
  let loginAttempts = 0;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes("/auth/me")) {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Sesiune invalidă." }),
      });
      return;
    }
    if (path.includes("/auth/login")) {
      loginAttempts += 1;
      if (loginAttempts <= 4) {
        const warning =
          loginAttempts === 4
            ? "Parolă incorectă. ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca adresa IP să fie blocată permanent."
            : "Numele de utilizator sau parola sunt incorecte.";
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ detail: warning }),
          headers: loginAttempts === 4
            ? { "X-Login-Warning": "one-attempt-remaining" }
            : {},
        });
        return;
      }
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "Adresa IP a fost blocată permanent. Contactează administratorul.",
        }),
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: `Unhandled API request in test: ${path}` }),
    });
  });

  await page.goto("/admin/login");
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.getByLabel("Nume de utilizator").fill("test-user");
    await page.getByLabel("Parolă").fill("wrong-password");
    await page.getByRole("button", { name: "Intră în panou" }).click();
    if (attempt === 4) {
      await expect(page.locator('p[role="alert"]')).toContainText(
        "a patra încercare nereușită",
      );
      await expect(page.locator('p[role="alert"]')).toContainText(
        "o singură încercare",
      );
    }
  }

  await page.getByLabel("Nume de utilizator").fill("test-user");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page).toHaveURL("/ip-blocat");
  await expect(
    page.getByRole("heading", { name: "Adresă IP blocată" }),
  ).toBeVisible();
  await expect(page.getByText(/contactează administratorul platformei/i)).toBeVisible();
  expect(loginAttempts).toBe(5);
});

test("banned IP is redirected from the authentication page to the block notice", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        detail: "Adresa IP este blocată permanent. Contactează administratorul.",
      }),
    }),
  );

  await page.goto("/admin/login");
  await expect(page).toHaveURL("/ip-blocat");
  await expect(
    page.getByRole("heading", { name: "Adresă IP blocată" }),
  ).toBeVisible();
  await expect(page.getByText(/contactează administratorul platformei/i)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Înapoi la pagina principală" }),
  ).toHaveAttribute("href", "/");
});

test("banned IP is also redirected when opening the admin workspace directly", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        detail: "Adresa IP este blocată permanent. Contactează administratorul.",
      }),
    }),
  );

  await page.goto("/admin");
  await expect(page).toHaveURL("/ip-blocat");
  await expect(
    page.getByRole("heading", { name: "Adresă IP blocată" }),
  ).toBeVisible();
});

test("login displays the one-attempt-remaining warning after the fourth failed attempt", async ({ page }) => {
  const warning =
    "Numele de utilizator sau parola sunt incorecte. ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca adresa IP să fie blocată permanent.";
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes("/auth/me")) {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Sesiune invalidă." }),
      });
      return;
    }
    if (path.includes("/auth/login")) {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ detail: warning }),
        headers: { "X-Login-Warning": "one-attempt-remaining" },
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: `Unhandled API request in test: ${path}` }),
    });
  });
  await page.goto("/admin/login");
  await page.getByLabel("Nume de utilizator").fill("admin-test");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(
    "a patra încercare nereușită în 15 minute",
  );
  await expect(page.locator('p[role="alert"]')).toContainText(
    "o singură încercare",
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
