import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";
import { SITE_PORT } from "./support/servers";

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** Stubs the API and keeps every Web Vitals report the page sends. */
async function collectReports(page: Page, status = 204) {
  const reports: { body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  await page.route("**/api/v1/**", (route) => route.fulfill(json(feedPage())));
  await page.route("**/api/v1/vitals", async (route) => {
    const request = route.request();
    reports.push({ body: request.postDataJSON(), headers: await request.allHeaders() });
    await route.fulfill({ status });
  });
  return reports;
}

/** Playwright says it is automated; a visitor's browser does not. */
const asVisitor = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));

/** Web Vitals are final once the visitor interacts and leaves the page. */
async function leave(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const names = (reports: { body: Record<string, unknown> }[]) =>
  reports.map((report) => report.body.name);

test("monitoring: a production page reports its Web Vitals without personal data", async ({ page, context }) => {
  await context.addCookies([{ name: "cse_browser_id", value: "secret", url: `http://127.0.0.1:${SITE_PORT}` }]);
  const reports = await collectReports(page);
  await asVisitor(page);
  await page.goto("/noutati/noutate-de-distribuit?utm=ana@example.test");
  await leave(page);

  await expect.poll(() => names(reports)).toEqual(expect.arrayContaining(["LCP", "CLS"]));
  for (const { body, headers } of reports) {
    expect(Object.keys(body).sort()).toEqual(["device", "name", "page", "value"]);
    expect(body.page).toBe("news-article");
    expect(body.device).toBe("desktop");
    expect(headers.cookie).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("ana@example.test");
  }
  // Leaving a second time sends nothing again.
  const sent = reports.length;
  await leave(page);
  expect(names(reports).filter((name) => name === "LCP")).toHaveLength(1);
  expect(reports.length).toBeGreaterThanOrEqual(sent);
});

/** A visit that moves on inside the site and meets a slow click there. */
async function slowClickAfterMoving(page: Page) {
  const reports = await collectReports(page);
  await asVisitor(page);
  await page.goto("/implica-te");
  await page.waitForLoadState("networkidle");
  await page.locator('a[href="/confidentialitate"]').first().click();
  await expect(page).toHaveURL(/\/confidentialitate$/);
  await page.waitForLoadState("networkidle");
  // A click that keeps the browser busy, so it is the worst one.
  await page.evaluate(() => {
    document.addEventListener("click", () => {
      const end = performance.now() + 300;
      while (performance.now() < end);
    });
  });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  // The browser times an interaction only once the next frame is on screen.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))),
  );
  await leave(page);
  const slow = () =>
    reports.find((report) => report.body.name === "INP" && Number(report.body.value) >= 300);
  await expect.poll(() => slow()?.body.page).toBe("privacy");
  return (name: string) =>
    reports.filter((report) => report.body.name === name).map((report) => report.body.page);
}

test("monitoring: each page of a visit is measured under its own kind", async ({ page }) => {
  const pagesOf = await slowClickAfterMoving(page);
  expect(pagesOf("LCP")).toEqual(["get-involved", "privacy"]);
  await expect.poll(() => pagesOf("CLS")).toEqual(["get-involved", "privacy"]);
});

test("monitoring: without soft navigations a slow click still counts where it happened", async ({ page }) => {
  await page.addInitScript(() => {
    const types = PerformanceObserver.supportedEntryTypes.filter((type) => type !== "soft-navigation");
    Object.defineProperty(PerformanceObserver, "supportedEntryTypes", { get: () => types });
  });
  const pagesOf = await slowClickAfterMoving(page);
  // One set for the whole visit: the load stays with the first page.
  expect(pagesOf("LCP")).toEqual(["get-involved"]);
});

test("monitoring: a failing collector does not disturb the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await collectReports(page);
  let attempts = 0;
  await page.route("**/api/v1/vitals", (route) => {
    attempts += 1;
    return route.abort();
  });
  await asVisitor(page);
  await page.goto("/implica-te");
  await leave(page);

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The report was really tried, and its failure stayed out of sight.
  await expect.poll(() => attempts).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("monitoring: an automated browser is not counted as a visitor", async ({ page }) => {
  const reports = await collectReports(page);
  await page.goto("/implica-te");
  await leave(page);
  await page.waitForLoadState("networkidle");
  expect(reports).toEqual([]);
});

const summary = {
  generated_at: "2026-01-02T10:00:00Z",
  days: 7,
  release: "abc1234",
  alerts: ["12 din 40 cereri au eșuat în ultimele 15 minute."],
  requests: 40,
  server_errors: 12,
  database_locked: 1,
  email: {
    pending: 3, retrying: 2, failed: 1, overdue: 1, oldest_pending_minutes: 42,
    retries_in_period: 4, failures_in_period: 1,
  },
  routes: [{
    route: "GET /api/v1/posts/feed", requests: 40, server_errors: 12, client_errors: 0,
    p75_ms: 100, p75_over: false, p95_ms: 5000, p95_over: true,
    query_p95_ms: null, query_p95_over: false,
  }],
  vitals: [{
    metric: "LCP", page: "home", device: "mobile", samples: 20,
    p75: 4000, p75_over: false, rating: "needs-improvement",
  }],
  trend: [{
    day: "2026-01-02", release: "abc1234", requests: 40, server_errors: 12,
    p75_ms: 100, p75_over: false, lcp_p75_ms: 4000, lcp_p75_over: false,
  }],
};

test("monitoring: the administrator sees alerts, the e-mail queue and the measurements", async ({ page }) => {
  let failing = true;
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(json({
        username: "ci-admin", display_name: "Membru CI", role: "admin",
        member_id: null, must_change_password: false,
      }));
    }
    if (path.endsWith("/monitoring")) {
      return route.fulfill(
        failing ? json({ detail: "Măsurătorile nu sunt disponibile." }, 500) : json(summary),
      );
    }
    return route.fulfill(json([]));
  });
  await page.goto("/admin#monitorizare");

  const section = page.locator("#monitorizare");
  await expect(section.getByRole("button", { name: /Reîncearcă|Încearcă din nou/ })).toBeVisible();
  failing = false;
  await section.getByRole("button", { name: /Reîncearcă|Încearcă din nou/ }).click();

  await expect(section.getByRole("alert")).toContainText("12 din 40 cereri au eșuat");
  await expect(section).toContainText("E-mailuri: 3 în așteptare (2 se reîncearcă, 1 întârziate), 1 netrimise.");
  await expect(section.getByRole("row", { name: /posts\/feed/ })).toContainText("> 5000 ms");
  await expect(section.getByRole("row", { name: /LCP home/ })).toContainText("de îmbunătățit");
  await expect(section.getByRole("row", { name: /2026-01-02/ })).toContainText("abc1234");
});

test("monitoring: the privacy page says what is measured", async ({ page }) => {
  await page.goto("/confidentialitate");
  await expect(page.getByRole("heading", { name: "Măsurători de performanță" })).toBeVisible();
});
