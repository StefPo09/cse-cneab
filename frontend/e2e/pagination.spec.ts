import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const post = (id: number, title: string) => ({
  id,
  slug: `articol-${id}`,
  title,
  summary: "Rezumat de test.",
  post_type: "news",
  cover_image_url: null,
  published_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

const event = (id: number, title: string, startsAt = "2099-01-01T10:00:00") => ({
  id,
  slug: `eveniment-${id}`,
  title,
  summary: "Descriere scurtă.",
  location: null,
  starts_at: startsAt,
  ends_at: null,
  cover_image_url: null,
  updated_at: "2026-01-01T00:00:00Z",
});

const sharedDocument = (id: number, title: string, category: string) => ({
  id,
  title,
  description: null,
  category,
  file_url: "https://example.com/fisier.txt",
  file_name: "fisier.txt",
  is_public: true,
  published_at: "2026-01-01T00:00:00Z",
});

/** Answers the feeds through `answer` and records what was asked of them. */
async function stubFeeds(
  page: Page,
  answer: (url: URL) => { body: unknown; status?: number; wait?: Promise<void> },
) {
  const requested: URL[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.endsWith("/feed")) return route.fulfill(json([]));
    requested.push(url);
    const { body, status, wait } = answer(url);
    await wait;
    return route.fulfill(json(body, status));
  });
  return requested;
}

const cardTitle = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

for (const archive of [
  { path: "/noutati", type: "news", button: "Încarcă mai multe noutăți" },
  { path: "/rezultate", type: "impact", button: "Încarcă mai multe rezultate" },
]) {
  test(`pagination: ${archive.path} adds the next page once`, async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const requested = await stubFeeds(page, (url) =>
      url.searchParams.get("cursor") === "pagina-2"
        ? { body: feedPage([post(2, "Al doilea"), post(3, "Al treilea")]), wait: held }
        : { body: feedPage([post(1, "Primul"), post(2, "Al doilea")], "pagina-2") },
    );
    await page.goto(archive.path);
    await expect(cardTitle(page, "Primul")).toBeVisible();
    await expect(cardTitle(page, "Al treilea")).toHaveCount(0);

    await page.getByRole("button", { name: archive.button }).click();
    const busy = page.getByRole("button", { name: "Se încarcă..." });
    await expect(busy).toBeDisabled();
    await busy.click({ force: true });
    release();

    await expect(cardTitle(page, "Al treilea")).toBeVisible();
    // An item sent twice is shown once, and there is nothing left to ask for.
    await expect(cardTitle(page, "Al doilea")).toHaveCount(1);
    await expect(page.getByRole("button", { name: archive.button })).toHaveCount(0);
    expect(requested.map((url) => url.searchParams.get("cursor"))).toEqual([null, "pagina-2"]);
    expect(requested.every((url) => url.searchParams.get("type") === archive.type)).toBe(true);
  });
}

test("pagination: a failed next page keeps the results and can be retried", async ({ page }) => {
  let fail = true;
  await stubFeeds(page, (url) => {
    if (!url.searchParams.get("cursor")) {
      return { body: feedPage([post(1, "Primul")], "pagina-2") };
    }
    return fail
      ? { body: { detail: "Eroare de test." }, status: 500 }
      : { body: feedPage([post(2, "Al doilea")]) };
  });
  await page.goto("/noutati");

  const more = page.getByRole("button", { name: "Încarcă mai multe noutăți" });
  await more.click();
  await expect(page.getByRole("alert").filter({ hasText: "Nu am putut încărca mai multe" })).toBeVisible();
  await expect(cardTitle(page, "Primul")).toBeVisible();

  fail = false;
  await more.click();
  await expect(cardTitle(page, "Al doilea")).toBeVisible();
  await expect(page.getByText("Nu am putut încărca mai multe")).toHaveCount(0);
});

test("pagination: news search is done by the server, with diacritics", async ({ page }) => {
  const requested = await stubFeeds(page, (url) => {
    const query = url.searchParams.get("q");
    if (!query) return { body: feedPage([post(1, "Primul")], "pagina-2") };
    if (query === "ședință") return { body: feedPage([post(5, "Ședința lunară")]) };
    return { body: feedPage() };
  });
  await page.goto("/noutati");
  await expect(cardTitle(page, "Primul")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Caută în noutăți" });
  await search.pressSequentially("ședință");
  await expect(cardTitle(page, "Ședința lunară")).toBeVisible();
  await expect(cardTitle(page, "Primul")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Încarcă mai multe noutăți" })).toHaveCount(0);
  // One request once typing stops, not one for every letter.
  expect(requested.map((url) => url.searchParams.get("q"))).toEqual([null, "ședință"]);

  await search.fill("inexistent");
  await expect(page.getByText("Nu am găsit noutăți care să corespundă căutării.")).toBeVisible();
  await search.fill("");
  await expect(cardTitle(page, "Primul")).toBeVisible();
});

test("pagination: documents are filtered and searched by the server", async ({ page }) => {
  const rules = sharedDocument(1, "Regulament", "Regulamente");
  const report = sharedDocument(2, "Raport anual", "Rapoarte");
  const categories = ["Rapoarte", "Regulamente"];
  const requested = await stubFeeds(page, (url) => {
    const { searchParams } = url;
    if (searchParams.get("cursor")) return { body: { ...feedPage([report]), categories } };
    if (searchParams.get("category") === "Rapoarte") {
      return { body: { ...feedPage(searchParams.get("q") ? [] : [report]), categories } };
    }
    return { body: { ...feedPage([rules], "pagina-2"), categories } };
  });
  await page.goto("/documente");
  await expect(cardTitle(page, "Regulament")).toBeVisible();

  await page.getByRole("button", { name: "Încarcă mai multe documente" }).click();
  await expect(cardTitle(page, "Raport anual")).toBeVisible();

  await page.getByRole("button", { name: "Rapoarte", exact: true }).click();
  await expect(cardTitle(page, "Regulament")).toHaveCount(0);
  await expect(cardTitle(page, "Raport anual")).toBeVisible();

  await page.getByRole("searchbox", { name: "Caută documente" }).fill("ședințe");
  await expect(page.getByText("Nu am găsit documente")).toBeVisible();
  const last = requested.at(-1)!.searchParams;
  expect([last.get("q"), last.get("category"), last.get("cursor")]).toEqual(["ședințe", "Rapoarte", null]);
});

test("pagination: a link to a later document loads pages until it is shown", async ({ page }) => {
  const requested = await stubFeeds(page, (url) =>
    url.searchParams.get("cursor")
      ? { body: feedPage([sharedDocument(9, "Document vechi", "Rapoarte")], "pagina-3") }
      : { body: feedPage([sharedDocument(1, "Regulament", "Regulamente")], "pagina-2") },
  );
  await page.goto("/documente#document-9");

  await expect(page.locator("#document-9")).toBeFocused();
  await expect(page.locator("#document-9")).toBeInViewport();
  // Nothing is loaded beyond the linked document.
  expect(requested.map((url) => url.searchParams.get("cursor"))).toEqual([null, "pagina-2"]);
});

test("pagination: upcoming and past events load separately", async ({ page }) => {
  const requested = await stubFeeds(page, (url) => {
    const when = url.searchParams.get("when");
    if (url.searchParams.get("cursor")) return { body: feedPage([event(3, "Mai târziu")]) };
    return when === "past"
      ? { body: feedPage([event(2, "Încheiat", "2020-01-01T10:00:00")]) }
      : { body: feedPage([event(1, "Curând")], "pagina-2") };
  });
  await page.goto("/evenimente");
  await expect(cardTitle(page, "Curând")).toBeVisible();
  await expect(cardTitle(page, "Încheiat")).toBeVisible();

  await expect(page.getByRole("button", { name: "Încarcă mai multe evenimente anterioare" })).toHaveCount(0);
  await page.getByRole("button", { name: "Încarcă mai multe evenimente viitoare" }).click();
  await expect(cardTitle(page, "Mai târziu")).toBeVisible();

  await page.getByRole("button", { name: "Trecute" }).click();
  await expect(cardTitle(page, "Curând")).toHaveCount(0);
  await expect(cardTitle(page, "Încheiat")).toBeVisible();
  expect(requested.map((url) => `${url.searchParams.get("when")}:${url.searchParams.get("cursor")}`).sort()).toEqual([
    "past:null",
    "upcoming:null",
    "upcoming:pagina-2",
  ]);
});

test("pagination: the calendar asks for one month at a time", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
  const requested = await stubFeeds(page, (url) => {
    const month = url.searchParams.get("month");
    if (!month) return { body: feedPage([event(1, "Curând")]) };
    if (month === "2026-12") {
      return url.searchParams.get("cursor")
        ? { body: feedPage([event(3, "Serbare", "2026-12-20T10:00:00")]) }
        : { body: feedPage([event(2, "Târg", "2026-12-05T10:00:00")], "pagina-2") };
    }
    return { body: feedPage() };
  });
  await page.goto("/evenimente");
  await page.getByRole("button", { name: "Calendar" }).click();

  const calendar = page.getByRole("region", { name: "Calendarul evenimentelor" });
  await expect(calendar.getByRole("link", { name: "Târg" })).toBeVisible();
  await expect(calendar.getByRole("link", { name: "Serbare" })).toBeVisible();

  await page.getByRole("button", { name: "Trecute" }).click();
  await expect(calendar.getByRole("link", { name: "Târg" })).toBeVisible();
  await expect(calendar.getByRole("link", { name: "Serbare" })).toHaveCount(0);

  await calendar.getByRole("button", { name: "Luna următoare" }).click();
  await expect(calendar.getByText("Nu sunt evenimente care să corespundă")).toBeVisible();
  expect(requested.some((url) => url.searchParams.get("month") === "2027-01")).toBe(true);
});

test("pagination: the homepage asks only for what it shows", async ({ page }) => {
  const requested = await stubFeeds(page, (url) => ({
    body: feedPage(url.pathname.includes("/posts") ? [post(1, "Primul")] : [event(1, "Curând")]),
  }));
  await page.goto("/");
  await expect(cardTitle(page, "Primul")).toBeVisible();
  await expect(cardTitle(page, "Curând")).toBeVisible();

  expect(requested.map((url) => `${url.pathname}${url.search}`).sort()).toEqual([
    "/api/v1/events/feed?when=upcoming&limit=3",
    "/api/v1/posts/feed?type=news&active=true&limit=3",
  ]);
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

// The sitemap is built on the server, so it needs an API of its own.
test("pagination: the sitemap follows every page of the feeds", async ({ request }) => {
  const api = createServer((incoming, response) => {
    const url = new URL(incoming.url ?? "/", "http://localhost");
    const second = url.searchParams.has("cursor");
    let body: unknown = [];
    if (url.pathname === "/api/v1/posts/feed") {
      body = feedPage([post(second ? 2 : 1, "Articol")], second ? null : "pagina-2");
    } else if (url.pathname === "/api/v1/events/feed") {
      body = feedPage([event(second ? 4 : 3, "Eveniment")], second ? null : "pagina-2");
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  const port = await freePort();
  const site = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      env: { ...process.env, BACKEND_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}` },
      stdio: "ignore",
    },
  );
  try {
    let sitemap = "";
    await expect(async () => {
      const response = await request.get(`http://127.0.0.1:${port}/sitemap.xml`);
      expect(response.ok()).toBeTruthy();
      sitemap = await response.text();
    }).toPass({ timeout: 30_000 });
    for (const path of ["noutati/articol-1", "noutati/articol-2", "evenimente/eveniment-3", "evenimente/eveniment-4"]) {
      expect(sitemap).toContain(`/${path}<`);
    }
  } finally {
    site.kill();
    api.closeAllConnections();
    await new Promise((resolve) => api.close(resolve));
  }
});
