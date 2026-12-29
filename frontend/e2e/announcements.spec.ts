import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";
import { SSR_URL, STUB_URL } from "./support/servers";

const base = {
  excerpt: "Rezumat de test.",
  content: "Conținut de test.",
  cover_image_url: null,
  post_type: "news",
  status: "published",
  category: "general",
  tags: [],
  is_pinned: false,
  expires_at: null,
  is_expired: false,
  content_updated_at: null,
  published_at: "2026-01-01T10:00:00Z",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-01T10:00:00Z",
};

const posts = [
  {
    ...base,
    id: 1,
    slug: "burse",
    title: "Depunerea dosarelor de bursă",
    category: "important",
    tags: ["burse"],
    is_pinned: true,
    content_updated_at: "2026-02-03T10:00:00Z",
  },
  { ...base, id: 2, slug: "concurs", title: "Concurs de eseuri", category: "opportunity", tags: ["concursuri", "cultura"] },
  { ...base, id: 3, slug: "vechi", title: "Program din vacanță", is_pinned: true, is_expired: true },
];

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const card = (page: Page, title: string) =>
  page.locator("article.brand-card").filter({ has: page.getByRole("heading", { name: title }) });

for (const viewport of [
  { width: 390, height: 800 },
  { width: 1280, height: 800 },
]) {
  test(`announcements: labels and archive filters work at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    // The server filters; this stands in for it.
    await page.route("**/api/v1/**", (route) => {
      const asked = new URL(route.request().url()).searchParams;
      const items = posts.filter(
        (post) =>
          (!asked.get("category") || post.category === asked.get("category")) &&
          (!asked.get("tag") || post.tags.includes(asked.get("tag") as never)),
      );
      return route.fulfill(
        json({
          ...feedPage(items.map((post) => ({ ...post, summary: post.excerpt }))),
          categories: ["general", "important", "opportunity"],
          tags: ["burse", "concursuri", "cultura"],
        }),
      );
    });
    await page.goto("/noutati");

    const pinned = card(page, "Depunerea dosarelor de bursă");
    await expect(pinned.getByText("Fixat", { exact: true })).toBeVisible();
    await expect(pinned.getByText("Important")).toBeVisible();
    await expect(pinned).toContainText("actualizat la 3 februarie 2026");
    const expired = card(page, "Program din vacanță");
    await expect(expired.getByText("Expirat", { exact: true })).toBeVisible();
    await expect(expired.getByText("Fixat", { exact: true })).toHaveCount(0);

    await page.getByLabel("Categorie").selectOption({ label: "Oportunitate" });
    await expect(page.locator("article.brand-card")).toHaveCount(1);
    await expect(card(page, "Concurs de eseuri")).toBeVisible();

    await page.getByLabel("Etichetă").selectOption({ label: "Burse" });
    await expect(page.getByText("Nu am găsit noutăți care să corespundă căutării.")).toBeVisible();

    await page.getByLabel("Categorie").selectOption({ label: "Toate categoriile" });
    await expect(card(page, "Depunerea dosarelor de bursă")).toBeVisible();
    await expect(page.locator("article.brand-card")).toHaveCount(1);
  });
}

test("announcements: the homepage asks only for posts that have not expired", async ({ page }) => {
  const requested: string[] = [];
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/posts/feed")) requested.push(url.search);
    return route.fulfill(json(feedPage()));
  });
  await page.goto("/");

  await expect.poll(() => requested.length).toBeGreaterThan(0);
  expect(new URLSearchParams(requested[0]).get("active")).toBe("true");
});

/** The article form; documents have a title field too. */
const editor = (page: Page) =>
  page.locator("form").filter({ has: page.getByRole("button", { name: "Salvează conținutul" }) });

async function openEditor(page: Page, save: (body: Record<string, unknown>) => ReturnType<typeof json>) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(
        json({ username: "ci-admin", display_name: "Membru CI", role: "admin", member_id: null, must_change_password: false }),
      );
    }
    if (route.request().method() === "POST" && path.endsWith("/posts")) {
      return route.fulfill(save(route.request().postDataJSON()));
    }
    return route.fulfill(json([]));
  });
  await page.goto("/admin#continut");
  await editor(page).getByLabel("Titlu", { exact: true }).fill("Depunerea dosarelor");
  await editor(page).getByLabel("Conținut", { exact: true }).fill("Depuneți dosarul până vineri.");
}

test("announcements: the editor previews and saves the new fields", async ({ page }) => {
  let saved: Record<string, unknown> = {};
  await openEditor(page, (body) => {
    saved = body;
    return json({ ...base, ...body, id: 4 }, 201);
  });

  await editor(page).getByLabel("Categorie").selectOption("important");
  await expect(page.getByText("Un anunț important spune ce au de făcut elevii")).toBeVisible();
  for (const tag of ["Burse", "Examene", "Sport", "Cultură"]) {
    await editor(page).getByRole("checkbox", { name: tag }).click();
  }
  await expect(editor(page).getByRole("checkbox", { name: "Cultură" })).not.toBeChecked();
  await editor(page).getByRole("checkbox", { name: /Fixează/ }).check();
  await editor(page).getByLabel("Expiră la").fill("2099-05-10T12:00");

  await editor(page).getByRole("button", { name: "Previzualizează" }).click();
  const preview = page.getByRole("region", { name: "Previzualizare" });
  await expect(preview.getByRole("heading", { name: "Depunerea dosarelor" })).toHaveCount(2);
  await expect(preview.getByText("Important").first()).toBeVisible();
  await preview.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin#continut$/);
  await editor(page).getByLabel("Titlu", { exact: true }).fill("Dosarele de bursă");
  await expect(preview.getByRole("heading", { name: "Dosarele de bursă" })).toHaveCount(2);

  await page.getByRole("button", { name: "Salvează conținutul" }).click();
  await expect(page.getByText("Articolul a fost salvat.")).toBeVisible();
  expect(saved).toMatchObject({
    slug: "dosarele-de-bursa",
    status: "draft",
    published_at: null,
    category: "important",
    tags: ["burse", "examene", "sport"],
    is_pinned: true,
  });
  expect(saved.expires_at).toBe(await page.evaluate(() => new Date("2099-05-10T12:00").toISOString()));
  await expect(preview).toHaveCount(0);
});

test("announcements: a refused pin keeps the text and says why", async ({ page }) => {
  const detail = "Pot fi fixate cel mult 2 articole în aceeași secțiune. Anulează mai întâi o fixare.";
  await openEditor(page, () => json({ detail }, 409));

  await page.getByRole("button", { name: "Salvează conținutul" }).click();

  await expect(page.getByText(detail)).toBeVisible();
  await expect(editor(page).getByLabel("Titlu", { exact: true })).toHaveValue("Depunerea dosarelor");
});

test("announcements: editing shows the article states and keeps the address", async ({ page }) => {
  const existing = { ...posts[0], is_expired: true, expires_at: "2026-03-01T10:00:00Z" };
  let saved: Record<string, unknown> = {};
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(
        json({ username: "ci-admin", display_name: "Membru CI", role: "admin", member_id: null, must_change_password: false }),
      );
    }
    if (route.request().method() === "PATCH") {
      saved = route.request().postDataJSON();
      return route.fulfill(json({ ...existing, ...saved }));
    }
    return route.fulfill(json(path.endsWith("/posts") ? [existing] : []));
  });
  await page.goto("/admin#continut");

  await expect(page.getByText("Publicat · Expirat")).toBeVisible();
  await page.getByText("Editează", { exact: true }).click();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Salvează modificările" }) });
  await form.getByRole("button", { name: "Previzualizează" }).click();

  const preview = form.getByRole("region", { name: "Previzualizare" });
  await expect(preview.getByText("Actualizat la 3 februarie 2026", { exact: true })).toBeVisible();
  await expect(preview.getByText("Expirat", { exact: true })).toHaveCount(2);
  await expect(preview.getByRole("list", { name: "Etichete" }).first()).toContainText("Burse");

  await form.getByLabel("Titlu", { exact: true }).fill("Titlu corectat");
  await form.getByRole("button", { name: "Salvează modificările" }).click();

  await expect(page.getByText("Articolul a fost actualizat.")).toBeVisible();
  expect(saved).not.toHaveProperty("slug");
  expect(saved).toMatchObject({
    title: "Titlu corectat",
    published_at: existing.published_at,
    category: "important",
    tags: ["burse"],
    is_pinned: true,
    expires_at: "2026-03-01T10:00:00.000Z",
  });
});

test("announcements: the article page shows the states and dates of a notice", async ({ page }) => {
  await page.goto("/noutati/anunt-expirat");

  await expect(page.getByRole("heading", { name: "Anunț expirat de test" })).toBeVisible();
  await expect(page.getByText("Important")).toBeVisible();
  await expect(page.getByText("Expirat", { exact: true })).toBeVisible();
  await expect(page.getByText("Fixat", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Etichete" })).toContainText("Burse");
  await expect(page.getByText("Publicat la 1 ianuarie 2026")).toBeVisible();
  await expect(page.getByText("Actualizat la 3 februarie 2026")).toBeVisible();
  await expect(page.locator('meta[property="article:modified_time"]')).toHaveAttribute(
    "content",
    "2026-02-03T10:00:00Z",
  );
});

test("announcements: the server renders the homepage without expired posts", async ({ request }) => {
  await request.get(`${SSR_URL}/`);

  const log: { path: string }[] = await (await request.get(`${STUB_URL}/__requests`)).json();
  const news = log.map((entry) => entry.path).filter((path) => path.includes("type=news") && path.includes("limit=3"));
  expect(news.length).toBeGreaterThan(0);
  expect(news.filter((path) => !path.includes("active=true"))).toEqual([]);
});
