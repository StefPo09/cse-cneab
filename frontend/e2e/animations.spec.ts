import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { feedPage } from "./feed";

const post = {
  id: 1,
  slug: "articol-de-test",
  title: "Articol de test",
  summary: "Rezumat de test.",
  cover_image_url: null,
  post_type: "news",
  published_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

async function stubPublicRequests(page: Page) {
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.endsWith("/feed")) return route.fulfill(json([]));
    return route.fulfill(json(feedPage(path.includes("/posts") ? [post] : [])));
  });
  await page.route("**/_next/image**", (route) => route.abort());
}

const animationName = (locator: Locator) =>
  locator.evaluate((element) => getComputedStyle(element).animationName);

// Calls focus() and reports whether the browser accepted it.
const canTakeFocus = (locator: Locator) =>
  locator.evaluate((element: HTMLElement) => {
    element.focus();
    return document.activeElement === element;
  });

test("animations: the homepage hero enters and ends fully visible", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");

  const heading = page.locator("#hero-heading");
  expect(await animationName(heading)).toBe("rise-in");
  await expect(heading).toHaveCSS("opacity", "1");
  await expect(heading).toHaveCSS("translate", "none");
});

test("animations: reduced motion removes the entrance and the scroll reveal", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubPublicRequests(page);
  await page.goto("/");

  expect(await animationName(page.locator("#hero-heading"))).toBe("none");
  for (const wrapper of await page.locator(".scroll-reveal").all()) {
    expect(await animationName(wrapper)).toBe("none");
    await expect(wrapper).toHaveCSS("opacity", "1");
  }

  const menu = page.locator('nav[aria-label="Navigare principală"]');
  await menu.locator("summary").click();
  await expect(menu.getByRole("link", { name: "Sondaje" })).toBeVisible();
});

test("animations: homepage sections reveal on scroll and on anchor links", async ({ page }) => {
  await stubPublicRequests(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");

  const team = page.locator("#echipa > .scroll-reveal");
  // Guards against a CSS build step dropping the scroll timeline.
  expect(
    await team.evaluate((element) => getComputedStyle(element).getPropertyValue("animation-timeline")),
  ).toContain("view(");
  await expect(team).toHaveCSS("opacity", "0");
  await team.evaluate((element) => element.scrollIntoView());
  await expect(team).toHaveCSS("opacity", "1");

  await page.goto("/#despre");
  await expect(page.locator("#despre > .scroll-reveal")).toHaveCSS("opacity", "1");
});

test("animations: only clickable cards lift on hover", async ({ page }) => {
  await stubPublicRequests(page);
  await page.goto("/");

  const pillar = page.locator("#despre article").first();
  await pillar.hover();
  await expect(pillar).toHaveCSS("translate", "none");

  await page.goto("/noutati");
  const card = page.locator("article.brand-card-link");
  await card.hover();
  await expect(card).toHaveCSS("translate", "0px -3px");

  // The card clips its link, so it draws the keyboard focus ring itself.
  await page.getByRole("searchbox").focus();
  await page.keyboard.press("Tab");
  await expect(card).toHaveCSS("outline-style", "solid");
  await expect(card).toHaveCSS("outline-width", "3px");
});

for (const menu of [
  { name: "desktop", width: 1280, nav: "Navigare principală", summary: "Mai multe" },
  { name: "mobile", width: 375, nav: "Navigare mobilă", summary: "Meniu" },
]) {
  test(`animations: the ${menu.name} menu opens and closes from the keyboard`, async ({ page }) => {
    await stubPublicRequests(page);
    await page.setViewportSize({ width: menu.width, height: 800 });
    await page.goto("/");

    const summary = page.locator("summary").filter({ hasText: menu.summary });
    const link = page.locator(`nav[aria-label="${menu.nav}"] a[href="/sondaje"]`);
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(link).toBeVisible();
    expect(await canTakeFocus(link)).toBe(true);

    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(link).toBeHidden();
    await expect.poll(() => canTakeFocus(link)).toBe(false);
  });
}

test("animations: poll results are drawn with a transform after voting", async ({ page }) => {
  const poll = {
    id: 1,
    question: "Întrebare de test?",
    description: null,
    status: "open",
    opens_at: null,
    closes_at: null,
    has_voted: true,
    voted_option_id: 1,
    options: [
      { id: 1, text: "Da", vote_count: 3 },
      { id: 2, text: "Nu", vote_count: 1 },
    ],
  };
  await page.route("**/api/v1/**", (route) => route.fulfill(json([poll])));
  await page.goto("/sondaje");

  const bar = page.locator(".poll-bar").first();
  await expect(bar).toHaveCSS("transform", "matrix(0.75, 0, 0, 1, 0, 0)");
  expect(await animationName(bar)).toBe("grow-x");
});

async function stubAdminRequests(page: Page, poll: { failCreate: boolean; loads: number }) {
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(
        json({ username: "ci-admin", display_name: "Membru CI", role: "admin", member_id: null }),
      );
    }
    if (path.endsWith("/team-presentation")) {
      return route.fulfill(
        json({ title: "CȘE", description: "Test.", updated_at: "2026-01-01T00:00:00Z" }),
      );
    }
    if (path.includes("/polls")) {
      if (route.request().method() === "POST") {
        return route.fulfill(
          poll.failCreate ? json({ detail: "Sondaj respins pentru test." }, 400) : json({}, 201),
        );
      }
      poll.loads += 1;
      return route.fulfill(
        json([
          {
            id: 1,
            question: "Întrebare de test?",
            description: null,
            status: "open",
            opens_at: null,
            closes_at: null,
            has_voted: false,
            voted_option_id: null,
            options: [
              { id: 1, text: "Da", vote_count: 3 },
              { id: 2, text: "Nu", vote_count: 1 },
            ],
          },
        ]),
      );
    }
    return route.fulfill(json([]));
  });
}

for (const outcome of [
  { name: "success", failCreate: false, role: "status", text: "Sondajul a fost creat." },
  { name: "error", failCreate: true, role: "alert", text: "Sondaj respins pentru test." },
]) {
  test(`animations: the admin ${outcome.name} message stays on screen`, async ({ page }) => {
    await stubAdminRequests(page, { failCreate: outcome.failCreate, loads: 0 });
    // Short enough that the form is far down the page.
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.goto("/admin#sondaje");

    await page.getByLabel("Întrebare", { exact: true }).first().fill("Alt sondaj?");
    await page.getByLabel("Opțiuni (una pe rând, minimum două)").fill("Da\nNu");
    await page.getByRole("button", { name: "Creează sondajul" }).click();

    const notice = page.locator(".admin-notice");
    await expect(notice).toHaveText(outcome.text);
    await expect(notice).toHaveAttribute("role", outcome.role);
    await expect(notice).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  });
}

test("animations: an open admin panel survives a data refresh without replaying", async ({ page }) => {
  const poll = { failCreate: false, loads: 0 };
  await stubAdminRequests(page, poll);
  await page.goto("/admin#sondaje");

  const panel = page.locator("#sondaje details").filter({ hasText: "Întrebare de test?" });
  await panel.locator("summary").click();
  const form = panel.locator("form");
  await expect(form).toBeVisible();
  const running = () => form.evaluate((element) => element.getAnimations().length);
  await expect.poll(running).toBe(0);

  const loadsBefore = poll.loads;
  await expect.poll(() => poll.loads, { timeout: 10_000 }).toBeGreaterThan(loadsBefore);
  await expect(form).toBeVisible();
  expect(await running()).toBe(0);
});

test("animations: login errors appear without any animation", async ({ page }) => {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(json({ detail: "Autentificare respinsă pentru test." }, 401)),
  );
  await page.goto("/admin/login");
  await page.getByLabel("Nume de utilizator").fill("invalid-user");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();

  const alert = page.locator('form p[role="alert"]');
  await expect(alert).toBeVisible();
  expect(await animationName(alert)).toBe("none");
});

for (const motion of ["no-preference", "reduce"] as const) {
  test(`animations: the login button reacts to hover (motion: ${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.route("**/api/v1/**", (route) => route.fulfill(json({ detail: "Neautentificat." }, 401)));
    await page.goto("/admin/login");

    const button = page.getByRole("button", { name: "Intră în panou" });
    await expect(button).toHaveCSS("cursor", "pointer");
    await expect(button).toHaveCSS("translate", "none");

    await button.hover();
    await expect(button).not.toHaveCSS("box-shadow", "none");
    await expect(button).toHaveCSS("translate", motion === "reduce" ? "none" : "0px -2px");
  });
}
