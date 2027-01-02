import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";

const transparentGif = Buffer.from(
  "R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
  "base64",
);

async function stubPublicRequests(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: route.request().url().includes("/feed") ? JSON.stringify(feedPage()) : "[]",
    }),
  );
  await page.route("**/_next/image**", (route) =>
    route.fulfill({ status: 200, contentType: "image/gif", body: transparentGif }),
  );
}

test("homepage keeps the idea and complaint forms separate", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");

  await expect(page).toHaveTitle("Consiliul Școlar al Elevilor CNEAB");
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

test("homepage forms sit side by side on wide screens and stack on narrow ones", async ({
  page,
}) => {
  await stubPublicRequests(page);
  const ideas = page.locator("#trimite-idee form");
  const complaints = page.locator("#trimite-sesizare form");

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(complaints).toBeVisible();
  const left = (await ideas.boundingBox())!;
  const right = (await complaints.boundingBox())!;
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(Math.abs(right.y - left.y)).toBeLessThan(1);
  expect(Math.abs(right.height - left.height)).toBeLessThan(1);

  await page.setViewportSize({ width: 390, height: 844 });
  const top = (await ideas.boundingBox())!;
  const bottom = (await complaints.boundingBox())!;
  expect(bottom.y).toBeGreaterThanOrEqual(top.y + top.height);
  expect(Math.abs(bottom.x - top.x)).toBeLessThan(1);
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
    "/intrebari-frecvente",
    "/implica-te",
    "/contact",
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
    "/intrebari-frecvente",
    "/implica-te",
    "/contact",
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
  await expect(page).toHaveTitle("Evenimente | Consiliul Școlar al Elevilor CNEAB");
  await page.goto("/offline.html");
  await expect(page).toHaveTitle("Ești offline | Consiliul Școlar al Elevilor CNEAB");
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
  await expect(page).toHaveTitle("Autentificare | Consiliul Școlar al Elevilor CNEAB");

  await page.getByLabel("Nume de utilizator").fill("invalid-user");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText(
    "Autentificare respinsă pentru test.",
  );
});

test("login password can be shown and hidden again", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Autentificare respinsă pentru test." }),
    }),
  );
  await page.goto("/admin/login");
  const password = page.getByLabel("Parolă");
  await password.fill("secret-password");
  await expect(password).toHaveAttribute("type", "password");

  const toggle = page.getByRole("button", { name: "Arată parola" });
  await expect(toggle.locator("svg")).toBeVisible();
  await expect(toggle).toHaveText("");
  await expect(toggle).toHaveCSS("cursor", "pointer");
  await toggle.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("secret-password");

  await page.getByRole("button", { name: "Ascunde parola" }).click();
  await expect(password).toHaveAttribute("type", "password");

  // Submitting hides a password that was left visible.
  await page.getByRole("button", { name: "Arată parola" }).click();
  await page.getByLabel("Nume de utilizator").fill("test-user");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('p[role="alert"]')).toBeVisible();
  await expect(password).toHaveAttribute("type", "password");
});

test("admin panel navigation matches each staff role", async ({ page }) => {
  const roleCases = [
    {
      role: "admin",
      media: true,
      events: true,
      presentation: true,
      siteContent: true,
      pollsShortcut: false,
    },
    {
      role: "president",
      media: true,
      events: true,
      presentation: true,
      siteContent: false,
      pollsShortcut: true,
    },
    {
      role: "vice_president",
      media: false,
      events: false,
      presentation: false,
      siteContent: false,
      pollsShortcut: true,
    },
    {
      role: "secretary",
      media: true,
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
            title: "Consiliul Școlar al Elevilor",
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
    await expect(navigation.getByRole("link", { name: "Securitate" })).toBeVisible();

    await expect(navigation.getByRole("link", { name: "Evenimente" })).toHaveCount(
      roleCase.events ? 1 : 0,
    );
    await expect(navigation.getByRole("link", { name: "Bibliotecă media" })).toHaveCount(
      roleCase.media ? 1 : 0,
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
    await expect(navigation.getByRole("link", { name: "Monitorizare" })).toHaveCount(
      roleCase.role === "admin" ? 1 : 0,
    );
  }
});

test("fifth failed-window login attempt redirects immediately to the block notice", async ({ page }) => {
  let loginAttempts = 0;
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Sesiune invalidă." }),
    }),
  );
  await page.route("**/api/v1/auth/login", async (route) => {
    loginAttempts += 1;
    if (loginAttempts <= 4) {
      const warning =
        loginAttempts === 4
          ? "Parolă incorectă. ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca acest browser să fie blocat permanent."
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
        detail: "Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul.",
      }),
    });
  });

  await page.goto("/admin/login");
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.getByLabel("Nume de utilizator").fill("test-user");
    await page.getByLabel("Parolă").fill("wrong-password");
    await page.getByRole("button", { name: "Intră în panou" }).click();
    await expect.poll(() => loginAttempts).toBe(attempt);
    if (attempt === 4) {
      await expect(page.locator('form p[role="alert"]')).toContainText(
        "a patra încercare nereușită",
      );
      await expect(page.locator('form p[role="alert"]')).toContainText("o singură încercare");
    }
  }

  await page.getByLabel("Nume de utilizator").fill("test-user");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect.poll(() => loginAttempts).toBe(5);
  await expect(page).toHaveURL("/ip-blocat");
  await expect(
    page.getByRole("heading", { name: "Browser blocat" }),
  ).toBeVisible();
  await expect(page.getByText(/contactează administratorul platformei/i)).toBeVisible();
});

test("banned IP is redirected from the authentication page to the block notice", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        detail: "Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul.",
      }),
    }),
  );

  await page.goto("/admin/login");
  await expect(page).toHaveURL("/ip-blocat");
  await expect(
    page.getByRole("heading", { name: "Browser blocat" }),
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
        detail: "Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul.",
      }),
    }),
  );

  await page.goto("/admin");
  await expect(page).toHaveURL("/ip-blocat");
  await expect(
    page.getByRole("heading", { name: "Browser blocat" }),
  ).toBeVisible();
});

test("login displays the one-attempt-remaining warning after the fourth failed attempt", async ({ page }) => {
  const warning =
    "Numele de utilizator sau parola sunt incorecte. ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca acest browser să fie blocat permanent.";
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Sesiune invalidă." }),
    }),
  );
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: warning }),
      headers: { "X-Login-Warning": "one-attempt-remaining" },
    }),
  );

  await page.goto("/admin/login");
  await page.getByLabel("Nume de utilizator").fill("admin-test");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('form p[role="alert"]')).toContainText(
    "a patra încercare nereușită în 15 minute",
  );
  await expect(page.locator('form p[role="alert"]')).toContainText("o singură încercare");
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

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

function staffUser(role: string, extra: Record<string, unknown> = {}) {
  return { username: `ci-${role}`, display_name: "Membru CI", role, member_id: null, ...extra };
}

test("admin manages accounts and removes a browser ban", async ({ page }) => {
  const banId = "a".repeat(64);
  let banned = true;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) return route.fulfill(json(staffUser("admin")));
    if (path.endsWith("/users")) {
      return route.fulfill(
        json([
          {
            id: 2,
            code: "user_2",
            username: "ci-secretar",
            first_name: "Secretar",
            last_name: "CI",
            email: null,
            role: "secretary",
            member_id: null,
            is_active: true,
            must_change_password: true,
          },
        ]),
      );
    }
    if (path.endsWith("/login-bans")) {
      return route.fulfill(
        json(
          banned
            ? [{ id: banId, banned_at: "2026-01-01T00:00:00+00:00", browser: "Chrome pe Windows", username: "ci-secretar" }]
            : [],
        ),
      );
    }
    if (path.endsWith(`/login-bans/${banId}`)) {
      banned = false;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith("/team-presentation")) {
      return route.fulfill(json({ title: "CȘE", description: "Test.", updated_at: "2026-01-01T00:00:00Z" }));
    }
    return route.fulfill(json([]));
  });

  await page.goto("/admin#conturi");
  await expect(page.getByRole("article", { name: "Cont ci-secretar" })).toContainText("parolă temporară");
  await page.locator("aside nav").getByRole("link", { name: "Browsere blocate" }).click();
  const bans = page.locator("#browsere-blocate");
  await expect(bans).toContainText("Chrome pe Windows");
  await bans.getByRole("button", { name: "Deblochează" }).click();
  await expect(bans).toContainText("Nu există browsere blocate.");
});

test("a temporary password must be replaced before the panel opens", async ({ page }) => {
  let changed = false;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(json(staffUser("secretary", { must_change_password: !changed })));
    }
    if (path.endsWith("/auth/password")) {
      changed = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json([]));
  });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Alege o parolă nouă" })).toBeVisible();
  await expect(page.locator("#notificari")).toHaveCount(0);
  await page.getByLabel("Parola temporară").fill("temporary-password");
  await page.getByLabel("Parola nouă (minimum 12 caractere)").fill("a-brand-new-password");
  await page.getByLabel("Repetă parola nouă").fill("a-brand-new-password");
  await page.getByRole("button", { name: "Schimbă parola" }).click();
  await expect(page.locator("#notificari")).toBeVisible();
});

test("login shows how long a delayed address has to wait", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) => route.fulfill(json({ detail: "Sesiune invalidă." }, 401)));
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill(
      json({ detail: "Prea multe încercări de autentificare. Încearcă din nou peste 30 secunde." }, 429),
    ),
  );

  await page.goto("/admin/login");
  await page.getByLabel("Nume de utilizator").fill("admin-test");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('form p[role="alert"]')).toContainText("peste 30 secunde");
});

type SentRequest = { method: string; path: string; body: unknown };

// A small stateful stand-in for the account API that records every change sent.
async function openAccountsPanel(page: Page, failWith?: { status: number; detail: unknown }) {
  const sent: SentRequest[] = [];
  const member = {
    id: 7,
    name: "Membru Liber",
    position: "Vicepreședinte",
    bio: null,
    responsibilities: null,
    projects: null,
    achievements: null,
    contact_email: null,
    contact_url: null,
    photo_url: null,
    display_order: 1,
    is_active: true,
    updated_at: "2026-01-01T00:00:00Z",
  };
  const account = {
    id: 2,
    code: "user_2",
    username: "ci-secretar",
    first_name: "Secretar",
    last_name: "CI",
    email: null as string | null,
    role: "secretary",
    member_id: null as number | null,
    is_active: true,
    must_change_password: false,
  };
  const accounts = [account];

  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (request.method() !== "GET") {
      const body: unknown = request.postDataJSON();
      sent.push({ method: request.method(), path, body });
      if (failWith) return route.fulfill(json({ detail: failWith.detail }, failWith.status));
      if (path === "/users") {
        const created = { ...account, ...(body as object), id: 3, must_change_password: true };
        accounts.push(created);
        return route.fulfill(json(created, 201));
      }
      if (path === "/users/2") {
        Object.assign(account, body);
        return route.fulfill(json(account));
      }
      return route.fulfill({ status: 204 });
    }
    if (path === "/auth/me") return route.fulfill(json(staffUser("admin")));
    if (path === "/users") return route.fulfill(json(accounts));
    if (path === "/team-members") return route.fulfill(json([member]));
    if (path === "/team-presentation") {
      return route.fulfill(json({ title: "CȘE", description: "Test.", updated_at: "2026-01-01T00:00:00Z" }));
    }
    return route.fulfill(json([]));
  });

  await page.goto("/admin#conturi");
  const section = page.locator("#conturi");
  const card = section.getByRole("article", { name: "Cont ci-secretar" });
  await expect(card).toBeVisible();
  const createForm = section
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Creează contul" }) });
  return { sent, section, card, createForm };
}

async function fillNewAccount(createForm: ReturnType<Page["locator"]>) {
  await createForm.getByLabel(/^Utilizator/).fill("  nou.membru ");
  await createForm.getByLabel("Prenume").fill("Membru");
  await createForm.getByLabel("Nume", { exact: true }).fill("Nou");
  await createForm.getByLabel("Parolă inițială (temporară)").fill("temporary-password");
}

test("admin creates an account from the panel", async ({ page }) => {
  const { sent, section, createForm } = await openAccountsPanel(page);

  await fillNewAccount(createForm);
  await createForm.getByLabel("Rolul contului").selectOption("president");
  await createForm.getByLabel("Profil asociat").selectOption("7");
  await createForm.getByRole("button", { name: "Creează contul" }).click();

  await expect(section.getByRole("status")).toContainText("Contul a fost creat");
  expect(sent).toEqual([
    {
      method: "POST",
      path: "/users",
      body: {
        username: "nou.membru",
        first_name: "Membru",
        last_name: "Nou",
        email: null,
        role: "president",
        member_id: 7,
        password: "temporary-password",
      },
    },
  ]);
  await expect(section.getByRole("article", { name: "Cont nou.membru" })).toContainText("parolă temporară");
  await expect(createForm.getByLabel(/^Utilizator/)).toHaveValue("");
});

test("admin edits, resets and deactivates an account from the panel", async ({ page }) => {
  const { sent, section, card } = await openAccountsPanel(page);
  const status = section.getByRole("status");

  await card.getByRole("combobox", { name: /^Rol/ }).selectOption("vice_president");
  await expect(status).toContainText("Rolul a fost actualizat");
  await card.getByLabel("Profil din echipă").selectOption("7");
  await expect(status).toContainText("Profilul asociat a fost actualizat");

  await card.getByRole("textbox", { name: "Utilizator", exact: true }).fill("secretar-ci-nou");
  await card.getByLabel("Prenume").fill("Prenume Schimbat");
  await card.getByLabel("Nume", { exact: true }).fill("Nume Schimbat");
  await card.getByLabel("E-mail").fill("membru@example.com");
  await card.getByRole("button", { name: "Salvează" }).click();
  await expect(status).toContainText("Contul a fost actualizat");
  const updatedCard = section.getByRole("article", { name: "Cont secretar-ci-nou" });
  await expect(updatedCard).toBeVisible();

  await updatedCard.getByLabel("Parolă temporară nouă").fill("another-temporary-one");
  await updatedCard.getByRole("button", { name: "Resetează parola" }).click();
  await expect(status).toContainText("Parola temporară a fost setată");
  await expect(updatedCard.getByLabel("Parolă temporară nouă")).toHaveValue("");

  await updatedCard.getByRole("button", { name: "Dezactivează" }).click();
  await expect(updatedCard).toContainText("dezactivat");
  await updatedCard.getByRole("button", { name: "Reactivează" }).click();
  await expect(updatedCard.getByRole("button", { name: "Dezactivează" })).toBeVisible();

  expect(sent).toEqual([
    { method: "PATCH", path: "/users/2", body: { role: "vice_president" } },
    { method: "PATCH", path: "/users/2", body: { member_id: 7 } },
    { method: "PATCH", path: "/users/2", body: { username: "secretar-ci-nou", first_name: "Prenume Schimbat", last_name: "Nume Schimbat", email: "membru@example.com" } },
    { method: "POST", path: "/users/2/password", body: { password: "another-temporary-one" } },
    { method: "PATCH", path: "/users/2", body: { is_active: false } },
    { method: "PATCH", path: "/users/2", body: { is_active: true } },
  ]);
});

test("account form keeps its values and shows why saving failed", async ({ page }) => {
  const { section, createForm } = await openAccountsPanel(page, {
    status: 409,
    detail: "Numele de utilizator există deja.",
  });

  await fillNewAccount(createForm);
  await createForm.getByRole("button", { name: "Creează contul" }).click();

  await expect(section.getByRole("alert")).toHaveText("Numele de utilizator există deja.");
  await expect(createForm.getByLabel("Prenume")).toHaveValue("Membru");
});

test("account form turns a validation error list into a readable message", async ({ page }) => {
  const { section, createForm } = await openAccountsPanel(page, {
    status: 422,
    detail: [{ loc: ["body", "email"], msg: "value is not a valid email address" }],
  });

  await fillNewAccount(createForm);
  await createForm.getByRole("button", { name: "Creează contul" }).click();

  await expect(section.getByRole("alert")).toHaveText("Date invalide. Verifică câmpurile.");
});

test("account with the user role sees only its password form", async ({ page }) => {
  const requested: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    requested.push(path);
    if (path === "/auth/me") return route.fulfill(json(staffUser("user")));
    return route.fulfill(json({ detail: "Nu ai permisiunea necesară." }, 403));
  });

  await page.goto("/admin");

  await expect(page.getByText("Contul tău nu are acces la panoul de administrare.")).toBeVisible();
  await expect(page.getByLabel("Parola actuală")).toBeVisible();
  await expect(page.getByRole("button", { name: "Deconectare" })).toBeVisible();
  await expect(page.locator("#sesizari, #notificari, #conturi")).toHaveCount(0);
  expect(requested.filter((path) => path !== "/auth/me")).toEqual([]);
});

test("a notification opens to its full details", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me") return route.fulfill(json(staffUser("secretary")));
    if (path === "/notifications") {
      return route.fulfill(
        json([
          {
            id: 1,
            title: "IMPORTANTĂ · Sesizare nouă",
            message: "A fost trimisă o sesizare care necesită atenție.",
            details: "Nume: Elev CI\nMesaj: Textul complet al sesizării.",
            kind: "important",
            priority: "important",
            href: "/admin#sesizari",
            created_at: "2026-01-01T00:00:00Z",
            read_at: null,
          },
        ]),
      );
    }
    return route.fulfill(json([]));
  });

  await page.goto("/admin");
  const details = page.locator("#notificari").getByText("Textul complet al sesizării.");

  await expect(details).toBeHidden();
  await page.locator("#notificari").getByText("Vezi detaliile").click();
  await expect(details).toBeVisible();
});

test("admin sees failed emails and resends them", async ({ page }) => {
  let failed = true;
  const sent: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me") return route.fulfill(json(staffUser("admin")));
    if (path === "/emails/5/retry") {
      sent.push(route.request().method());
      failed = false;
      return route.fulfill({ status: 204 });
    }
    if (path === "/emails") {
      return route.fulfill(
        json({
          problem: null,
          without_address: ["Membru Fără"],
          deliveries: failed
            ? [
                {
                  id: 5,
                  recipient: "Secretar CI",
                  address: "secretar@example.com",
                  title: "Eveniment nou",
                  status: "failed",
                  attempts: 6,
                  last_error: "Autentificarea la serverul de e-mail a eșuat.",
                  created_at: "2026-01-01T00:00:00Z",
                  next_attempt_at: "2026-01-01T00:00:00Z",
                },
              ]
            : [],
        }),
      );
    }
    return route.fulfill(json([]));
  });

  await page.goto("/admin#emailuri");
  const section = page.locator("#emailuri");

  await expect(section).toContainText("Autentificarea la serverul de e-mail a eșuat.");
  await expect(section).toContainText("Fără adresă de e-mail: Membru Fără.");
  await section.getByRole("button", { name: "Retrimite" }).click();
  await expect(section).toContainText("Nu există e-mailuri în așteptare sau netrimise.");
  expect(sent).toEqual(["POST"]);
});

test("both forms say who receives the message and link to the privacy page", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");

  for (const button of ["Trimite ideea", "Trimite sesizarea"]) {
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: button }) });
    await expect(form).toContainText("în panoul securizat și pe e-mail");
    await expect(form).toContainText("După închidere, este păstrat 12 luni");
    await expect(form).toContainText("cel mult 5 mesaje pe zi");
    await expect(form.getByRole("link", { name: "Cum folosim datele tale" })).toHaveAttribute(
      "href",
      "/confidentialitate",
    );
  }

  await page.getByRole("link", { name: "Cum folosim datele tale" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Confidențialitate" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("șterse automat după 12 luni de la închidere");
  await expect(page.getByRole("main")).toContainText("se păstrează 30 de zile");
  await expect(page.getByRole("main")).toContainText("Adresează-te Consiliului Școlar al Elevilor");
});

test("both forms say when the daily sending limit is reached", async ({ page }) => {
  await stubPublicRequests(page);
  const detail = "Ai atins limita de 5 mesaje pe zi (idei și sesizări la un loc). Poți trimite din nou mâine.";
  await page.route("**/api/v1/feedback", (route) => route.fulfill(json({ detail }, 429)));
  await page.goto("/");

  for (const button of ["Trimite ideea", "Trimite sesizarea"]) {
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: button }) });
    await form.locator('[name="name"]').fill("Elev Test");
    await form.locator('[name="email"]').fill("elev@example.com");
    const category = form.locator('select[name="category"]');
    if (await category.count()) await category.selectOption({ index: 1 });
    await form.locator('[name="message"]').fill("Un mesaj de test pentru limita zilnică.");
    await form.getByRole("button", { name: button }).click();
    await expect(form).toContainText(detail);
  }
});

test("forgot password asks for a link from the login page", async ({ page }) => {
  let body: unknown;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/password/forgot") {
      body = route.request().postDataJSON();
      return route.fulfill(json({ detail: "Verifică e-mailul." }, 202));
    }
    return route.fulfill(json({ detail: "Neautentificat" }, 401));
  });

  await page.goto("/admin/login");
  await page.getByRole("link", { name: "Ai uitat parola?" }).click();
  await page.getByLabel("Utilizator sau e-mail").fill("briana.ster");
  await page.getByRole("button", { name: "Trimite linkul" }).click();

  await expect(page.getByRole("status")).toHaveText("Verifică e-mailul.");
  expect(body).toEqual({ identifier: "briana.ster" });
});

test("a reset link sets a new password", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    if (!route.request().url().endsWith("/auth/password/reset")) return route.fulfill(json([]));
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });

  await page.goto("/admin/resetare-parola#token=abc123");
  await page.getByLabel(/^Parola nouă/).fill("o-parola-foarte-noua");
  await page.getByLabel("Repetă parola nouă").fill("alta-parola-gresita");
  await page.getByRole("button", { name: "Salvează parola" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Parolele noi nu coincid.");

  await page.getByLabel("Repetă parola nouă").fill("o-parola-foarte-noua");
  await page.getByRole("button", { name: "Salvează parola" }).click();
  await expect(page.getByRole("status")).toContainText("Parola a fost schimbată.");
  expect(bodies).toEqual([{ token: "abc123", new_password: "o-parola-foarte-noua" }]);
  expect(new URL(page.url()).hash).toBe("");
});

test("images carry the alternative text written by the editors", async ({ page }) => {
  const base = { updated_at: "2026-01-01T00:00:00Z" };
  const member = {
    ...base,
    id: 7,
    name: "Membru Foto",
    position: "Președinte",
    bio: null,
    responsibilities: null,
    projects: null,
    achievements: null,
    contact_email: null,
    contact_url: null,
    photo_url: "https://example.org/portret.jpg",
    photo_alt: "Portret în bibliotecă",
    display_order: 1,
    is_active: true,
  };
  await stubPublicRequests(page);
  await page.route("https://example.org/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/gif", body: transparentGif }),
  );
  await page.route("**/api/v1/team-members**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([member, { ...member, id: 8, name: "Fără Descriere", photo_alt: null }]),
    }),
  );

  await page.goto("/echipa");

  await expect(page.getByAltText("Portret în bibliotecă")).toBeVisible();
  await expect(page.getByAltText("Fotografie portret: Fără Descriere")).toBeVisible();
});

test("editors add an event image and an old link does not block an edit", async ({ page }) => {
  const sent: { method: string; body: Record<string, unknown> }[] = [];
  const event = {
    id: 4,
    title: "Târg de carte",
    slug: "targ-de-carte",
    description: "Descriere de test.",
    location: null,
    starts_at: "2030-01-01T10:00:00Z",
    ends_at: null,
    cover_image_url: "http://example.org/vechi.jpg",
    cover_image_alt: null,
    status: "published",
    updated_at: "2026-01-01T00:00:00Z",
  };
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (request.method() !== "GET") {
      sent.push({ method: request.method(), body: request.postDataJSON() });
      return reply(event);
    }
    if (path === "/auth/me") {
      return reply({ username: "ci-admin", display_name: "CI", role: "admin", member_id: null });
    }
    return reply(path === "/events" ? [event] : []);
  });
  await page.goto("/admin#evenimente");
  const section = page.locator("#evenimente");

  await section.getByText("Verificări înainte de publicare").click();
  await expect(section.getByText(/Un al doilea membru autorizat/)).toBeVisible();

  const createForm = section
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Adaugă eveniment" }) });
  await createForm.getByLabel("Titlul evenimentului").fill("Seară de film");
  await createForm.getByLabel("Începe la").fill("2030-02-01T18:00");
  await createForm.getByLabel("Descriere", { exact: true }).fill("Film în aulă.");
  await createForm.getByLabel("Link imagine (opțional)").fill("https://example.org/afis.jpg");
  await createForm.getByLabel("Descriere imagine (text alternativ)").fill("Afișul serii de film");
  await createForm.getByRole("button", { name: "Adaugă eveniment" }).click();
  await expect(section.getByText("Verificări înainte de publicare")).toBeVisible();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].body).toMatchObject({
    cover_image_url: "https://example.org/afis.jpg",
    cover_image_alt: "Afișul serii de film",
  });

  await section.getByText("Editează").click();
  const editForm = section
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Salvează", exact: true }) });
  await editForm.getByLabel("Descriere imagine (text alternativ)").fill("Standuri cu cărți");
  await editForm.getByRole("button", { name: "Salvează", exact: true }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].body).toMatchObject({ cover_image_alt: "Standuri cu cărți" });
  expect(sent[1].body).not.toHaveProperty("cover_image_url");
});

test("buttons show the pointer cursor unless they are disabled", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");

  const submit = page.locator("#trimite-idee button[type=\"submit\"]");
  await expect(submit).toHaveCSS("cursor", "pointer");

  await submit.evaluate((button: HTMLButtonElement) => {
    button.disabled = true;
  });
  await expect(submit).toHaveCSS("cursor", "wait");
});
