import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

const START = new Date("2026-01-01T10:00:00Z").getTime();

const notification = {
  id: 1,
  title: "Sesizare nouă",
  message: "A fost trimisă o sesizare.",
  details: null,
  kind: "info",
  priority: "normal",
  href: null,
  created_at: "2026-01-01T00:00:00Z",
  read_at: null as string | null,
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** A signed-in panel; `answer` replaces the default reply to a notification poll. */
async function openPanel(page: Page) {
  const panel = {
    counts: {} as Record<string, number>,
    answer: null as null | ((route: Route) => Promise<void> | void),
    count: (path: string) => panel.counts[path] ?? 0,
  };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    panel.counts[path] = (panel.counts[path] ?? 0) + 1;
    if (path === "/auth/me") {
      return route.fulfill(
        json({ username: "ci", display_name: "Membru CI", role: "admin", member_id: null }),
      );
    }
    if (path === "/auth/logout") return route.fulfill({ status: 204 });
    if (path === "/notifications") {
      return panel.answer ? panel.answer(route) : route.fulfill(json([notification]));
    }
    return route.fulfill(json([]));
  });

  await page.clock.install({ time: START });
  await page.goto("/admin");
  await expect(page.locator("#notificari").getByText("Sesizare nouă")).toBeVisible();
  // From here on time moves only when a test says so.
  await page.clock.pauseAt(START + 60_000);
  await settle(page);
  return panel;
}

/** Real time for requests and their answers, which the fake clock does not control. */
const settle = (page: Page) => page.waitForTimeout(250);

async function advance(page: Page, milliseconds: number) {
  await page.clock.runFor(milliseconds);
  await settle(page);
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (value ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await settle(page);
}

test("polling pauses in a hidden tab and refreshes when it is shown again", async ({ page }) => {
  const panel = await openPanel(page);

  let before = panel.count("/notifications");
  await advance(page, 5_000);
  expect(panel.count("/notifications")).toBe(before + 1);

  await setHidden(page, true);
  before = panel.count("/notifications");
  const sessions = panel.count("/auth/me");
  await advance(page, 120_000);
  expect(panel.count("/notifications")).toBe(before);
  expect(panel.count("/auth/me")).toBe(sessions);

  await setHidden(page, false);
  expect(panel.count("/notifications")).toBe(before + 1);
  await advance(page, 5_000);
  expect(panel.count("/notifications")).toBe(before + 2);
});

test("polling never overlaps a request that is still on its way", async ({ page }) => {
  const panel = await openPanel(page);
  const held: Route[] = [];
  panel.answer = (route) => void held.push(route);

  await advance(page, 5_000);
  expect(held).toHaveLength(1);
  const before = panel.count("/notifications");
  await advance(page, 20_000);
  // Marking as read and returning to the tab both ask for fresh data.
  await page.locator("#notificari").getByRole("button", { name: "Marchează ca citită" }).click();
  await settle(page);
  await setHidden(page, true);
  await setHidden(page, false);
  expect(panel.count("/notifications")).toBe(before);

  panel.answer = null;
  await held[0].fulfill(json([notification]));
  await settle(page);
  expect(panel.count("/notifications")).toBe(before + 1);
});

test("polling backs off after failures and keeps the loaded data", async ({ page }) => {
  const panel = await openPanel(page);
  panel.answer = (route) => route.fulfill(json({ detail: "Serviciu indisponibil." }, 503));
  const section = page.locator("#notificari");

  let expected = panel.count("/notifications");
  // Each failure doubles the wait before the next attempt, up to five minutes.
  for (const wait of [5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]) {
    await advance(page, wait - 1_000);
    expect(panel.count("/notifications")).toBe(expected);
    await advance(page, 1_000);
    expected += 1;
    expect(panel.count("/notifications")).toBe(expected);
  }
  await expect(section.getByText("Sesizare nouă")).toBeVisible();
  await expect(page.getByText("Serviciu indisponibil.")).toBeVisible();

  panel.answer = null;
  await advance(page, 300_000);
  await expect(page.getByText("Serviciu indisponibil.")).toBeHidden();
  expected = panel.count("/notifications");
  await advance(page, 5_000);
  expect(panel.count("/notifications")).toBe(expected + 1);
});

test("polling gives up on a read that never answers and tries again", async ({ page }) => {
  const panel = await openPanel(page);
  panel.answer = () => {};

  await advance(page, 5_000);
  const before = panel.count("/notifications");
  await advance(page, 30_000);
  await expect(page.getByText("Serverul nu a răspuns la timp.")).toBeVisible();

  panel.answer = null;
  await advance(page, 10_000);
  expect(panel.count("/notifications")).toBe(before + 1);
  await expect(page.getByText("Serverul nu a răspuns la timp.")).toBeHidden();
});

test("polling stops for closed sections and after signing out", async ({ page }) => {
  const panel = await openPanel(page);
  const menu = page.locator("aside nav");

  await menu.getByRole("link", { name: "Sesizări" }).click();
  // The section's code arrives first; React then reveals it on a timer.
  await settle(page);
  await advance(page, 1_000);
  await expect(page.getByText("Nu există sesizări momentan.")).toBeVisible();
  let before = panel.count("/feedback");
  await advance(page, 30_000);
  expect(panel.count("/feedback")).toBe(before + 1);

  await menu.getByRole("link", { name: "Notificări" }).click();
  await settle(page);
  before = panel.count("/feedback");
  await advance(page, 90_000);
  await setHidden(page, true);
  await setHidden(page, false);
  expect(panel.count("/feedback")).toBe(before);

  await menu.getByRole("link", { name: "Sesizări" }).click();
  await settle(page);
  expect(panel.count("/feedback")).toBe(before + 1);

  await page.getByRole("button", { name: "Deconectare" }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await settle(page);
  const notifications = panel.count("/notifications");
  before = panel.count("/feedback");
  await advance(page, 90_000);
  await setHidden(page, true);
  await setHidden(page, false);
  expect(panel.count("/notifications")).toBe(notifications);
  expect(panel.count("/feedback")).toBe(before);
});
