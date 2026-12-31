import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";

const results = {
  query: "scoala",
  groups: [
    {
      type: "news",
      total: 12,
      items: [
        {
          id: 1,
          title: "Ziua Școlii",
          excerpt: "Toată școala <img src=x onerror=alert(1)> participă.",
          href: "/noutati/ziua-scolii",
          category: null,
          date: "2026-05-01T10:00:00",
        },
      ],
    },
    {
      type: "document",
      total: 1,
      items: [
        {
          id: 7,
          title: "Regulamentul școlii",
          excerpt: "",
          href: "/documente#document-7",
          category: "Regulamente",
          date: "2026-04-01T10:00:00",
        },
      ],
    },
  ],
};

/** Answers every search with `body` and records the queries asked. */
async function stubSearch(page: Page, body: unknown = results) {
  const queries: string[] = [];
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/api/v1/search?**", (route) => {
    queries.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  return queries;
}

test("search: submitting shows grouped, highlighted results at a shareable URL", async ({ page }) => {
  const queries = await stubSearch(page);
  await page.goto("/cautare");
  await expect(page).toHaveTitle("Căutare | Consiliul Școlar al Elevilor CNEAB");

  await page.getByRole("searchbox", { name: "Caută pe site" }).fill("  scoala ");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/cautare\?q=scoala$/);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Noutăți", "Documente"]);
  await expect(page.getByText("13 rezultate pentru „scoala”")).toBeVisible();
  await expect(page.getByText("Se afișează primele 1 din 12.")).toBeVisible();
  // The query has no diacritics; the marked text keeps them.
  await expect(page.locator("main mark").first()).toHaveText("școala");
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toHaveAttribute(
    "href",
    "/noutati/ziua-scolii",
  );
  // Markup in content stays text.
  await expect(page.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
  await expect(page.locator('main img[src="x"]')).toHaveCount(0);
  expect(queries).toEqual(["scoala"]);

  await page.reload();
  await expect(page.getByRole("searchbox")).toHaveValue("scoala");
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toBeVisible();
});

test("search: clear resets the query and history restores it", async ({ page }) => {
  await stubSearch(page);
  await page.goto("/cautare?q=scoala");
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toBeVisible();

  await page.getByRole("button", { name: "Șterge" }).click();
  await expect(page).toHaveURL(/\/cautare$/);
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toHaveCount(0);

  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("scoala");
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toBeVisible();
});

test("search: short queries ask nothing and empty answers say so", async ({ page }) => {
  const queries = await stubSearch(page, { query: "nimic", groups: [] });
  await page.goto("/cautare?q=a");
  await expect(page.getByText("Scrie între 2 și 80 de caractere.")).toBeVisible();
  expect(queries).toEqual([]);
  await expect(page.getByRole("searchbox")).toHaveAttribute("maxlength", "80");

  await page.getByRole("searchbox").fill("nimic");
  await page.getByRole("button", { name: "Caută", exact: true }).click();
  await expect(page.getByText("Nu am găsit nimic pentru „nimic”.")).toBeVisible();
});

test("search: a failed search can be retried", async ({ page }) => {
  await stubSearch(page);
  let failures = 1;
  await page.route("**/api/v1/search?**", (route) =>
    failures-- > 0 ? route.fulfill({ status: 500, body: "" }) : route.fallback(),
  );
  await page.goto("/cautare?q=scoala");

  await expect(page.getByText("Căutarea nu este disponibilă momentan.")).toBeVisible();
  await page.getByRole("button", { name: "Încearcă din nou" }).click();
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toBeVisible();
});

test("search: every public header leads to the search page", async ({ page }) => {
  await stubSearch(page);
  for (const path of [
    "/",
    "/noutati",
    "/rezultate",
    "/evenimente",
    "/echipa",
    "/echipa/1",
    "/sondaje",
    "/documente",
    "/cautare",
  ]) {
    await page.goto(path);
    await expect(
      page.locator(".site-header").getByRole("link", { name: "Caută pe site" }),
      path,
    ).toHaveAttribute("href", "/cautare");
  }
});

test("search: works from the keyboard on a phone with reduced motion", async ({ page }) => {
  await stubSearch(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const header = page.locator(".site-header");
  const entry = header.getByRole("link", { name: "Caută pe site" });
  const logo = header.getByRole("link", { name: "CȘE CNEAB - Acasă" });
  const [entryBox, logoBox] = [await entry.boundingBox(), await logo.boundingBox()];
  // On the logo's row, clear of it and of the screen edge.
  expect(entryBox!.y).toBeLessThan(logoBox!.y + logoBox!.height);
  expect(entryBox!.x).toBeGreaterThanOrEqual(logoBox!.x + logoBox!.width);
  expect(entryBox!.x + entryBox!.width).toBeLessThanOrEqual(375);

  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/cautare$/);
  const field = page.getByRole("searchbox", { name: "Caută pe site" });
  await field.focus();
  await expect(field).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.type("scoala");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: /Ziua Școlii/ })).toBeVisible();
  await expect(page.locator("main .motion-fade")).toHaveCSS("animation-name", "none");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBeTruthy();
});

test("search: a document result opens at its card", async ({ page }) => {
  await stubSearch(page);
  const documents = Array.from({ length: 12 }, (_, index) => ({
    id: index + 1,
    title: `Document ${index + 1}`,
    description: null,
    category: "Regulamente",
    file_url: "https://example.org/a.txt",
    file_name: null,
    is_public: true,
    published_at: "2026-04-01T10:00:00",
  }));
  await page.route("**/api/v1/documents/feed**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(feedPage(documents)),
    }),
  );
  await page.goto("/cautare?q=scoala");

  await page.getByRole("link", { name: /Regulamentul școlii/ }).click();
  await expect(page).toHaveURL(/\/documente#document-7$/);
  await expect(page.locator("#document-7")).toBeFocused();
  await expect(page.locator("#document-7")).toBeInViewport();
});

test("search: the desktop header keeps spare room beside the search link", async ({ page }) => {
  await stubSearch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  // Fonts render wider on some systems; without slack the menu wraps there.
  const spare = await page
    .locator('.site-header nav[aria-label="Navigare principală"]')
    .evaluate((nav) => {
      const boxes = [...nav.children].map((child) => child.getBoundingClientRect());
      const gap = parseFloat(getComputedStyle(nav).columnGap);
      const used = boxes.reduce((sum, box) => sum + box.width, 0) + gap * (boxes.length - 1);
      return nav.getBoundingClientRect().width - used;
    });
  expect(spare).toBeGreaterThanOrEqual(40);
});
