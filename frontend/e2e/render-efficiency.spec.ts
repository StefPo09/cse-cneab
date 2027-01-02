import { expect, test } from "@playwright/test";
import type { Locator, Page, Route } from "@playwright/test";

import { feedPage } from "./feed";

// What React must not render again (reference/react-rendering.md).

const DATE = "2026-01-01T10:00:00Z";

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** Answers the API; `answer` returns `undefined` for an empty list. */
async function stubApi(page: Page, answer: (url: URL, route: Route) => unknown) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(json(answer(new URL(route.request().url()), route) ?? [])),
  );
  await page.route("**/_next/image**", (route) => route.abort());
}

/**
 * React gives an element a new props object only when it renders it again.
 * Returns a check of whether that happened since this call.
 */
async function watchRender(element: Locator) {
  const props = () =>
    element.evaluateHandle((node) => {
      const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
      if (!key) throw new Error("Not an element rendered by React.");
      return (node as unknown as Record<string, object>)[key];
    });
  const before = await props();
  return async () =>
    !(await element.evaluate((node, previous) => {
      const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
      return (node as unknown as Record<string, object>)[key!] === previous;
    }, before));
}

const poll = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  question: `Sondaj ${id}?`,
  description: null,
  status: "open",
  opens_at: null,
  closes_at: null,
  has_voted: false,
  voted_option_id: null,
  options: [
    { id: id * 10 + 1, text: "Da", vote_count: 3 },
    { id: id * 10 + 2, text: "Nu", vote_count: 1 },
  ],
  ...extra,
});

const post = (id: number, title: string) => ({
  id,
  slug: `articol-${id}`,
  title,
  summary: "Rezumat.",
  cover_image_url: null,
  post_type: "news",
  published_at: DATE,
  created_at: DATE,
});

test("render efficiency: a poll countdown renders neither its card nor the other polls", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-05-01T10:00:00Z") });
  await stubApi(page, () => [poll(1, { closes_at: "2026-05-01T10:00:30Z" }), poll(2)]);
  await page.goto("/sondaje");

  const timer = page.getByRole("timer");
  await expect(timer).toContainText("Timp rămas");
  const shown = await timer.textContent();
  const closing = await watchRender(page.getByRole("heading", { name: "Sondaj 1?" }));
  const other = await watchRender(page.getByRole("heading", { name: "Sondaj 2?" }));

  await page.clock.runFor(3000);
  await expect(timer).not.toHaveText(shown!);
  expect(await closing()).toBe(false);
  expect(await other()).toBe(false);

  // At zero the card itself must change: its choices close.
  await page.clock.runFor(30_000);
  await expect(timer).toHaveText("Timpul pentru vot s-a încheiat");
  const card = page.locator("article").filter({ hasText: "Sondaj 1?" });
  await expect(card.getByRole("radio").first()).toBeDisabled();
  await expect(card.getByRole("button", { name: "Votează" })).toHaveCount(0);
  expect(await other()).toBe(false);
});

test("render efficiency: choosing and voting render only that poll", async ({ page }) => {
  await stubApi(page, (url) =>
    url.pathname.endsWith("/vote")
      ? poll(1, { has_voted: true, voted_option_id: 11 })
      : [poll(1), poll(2)],
  );
  await page.goto("/sondaje");

  const first = page.locator("article").filter({ hasText: "Sondaj 1?" });
  const second = page.locator("article").filter({ hasText: "Sondaj 2?" });
  await expect(first.getByRole("radio").first()).toBeEnabled();
  const other = await watchRender(second.getByRole("heading"));

  await first.getByRole("radio", { name: "Da" }).check();
  await first.getByRole("button", { name: "Votează" }).click();
  await expect(first).toContainText("Votul tău a fost înregistrat.");
  await expect(first).toContainText("3 · 75%");
  expect(await other()).toBe(false);
});

test("render efficiency: typing in the news search does not render the cards again", async ({ page }) => {
  await stubApi(page, (url) => {
    const query = url.searchParams.get("q");
    const posts = [post(1, "Balul bobocilor"), post(2, "Ziua porților deschise")];
    return feedPage(query ? posts.filter((item) => item.title.includes(query)) : posts);
  });
  await page.goto("/noutati");

  const card = page.getByRole("heading", { name: "Balul bobocilor" });
  await expect(card).toBeVisible();
  const rendered = await watchRender(card);
  const search = page.getByRole("searchbox");
  // Spaces change the box but not the query, so no new answer is involved.
  await search.pressSequentially("   ");
  await expect(search).toHaveValue("   ");
  expect(await rendered()).toBe(false);

  // A real search still reaches the list.
  await search.fill("Bal");
  await expect(page.getByRole("heading", { name: "Ziua porților deschise" })).toHaveCount(0);
  await expect(card).toBeVisible();
});

test("render efficiency: filtering events keeps the cards already shown", async ({ page }) => {
  const event = (id: number, title: string, startsAt: string) => ({
    id,
    slug: `eveniment-${id}`,
    title,
    summary: "Descriere.",
    location: null,
    starts_at: startsAt,
    ends_at: null,
    cover_image_url: null,
    status: "published",
  });
  await stubApi(page, (url) =>
    feedPage(
      url.searchParams.get("when") === "past"
        ? [event(2, "Eveniment trecut", "2020-01-01T10:00:00")]
        : [event(1, "Eveniment viitor", "2099-01-01T10:00:00")],
    ),
  );
  await page.goto("/evenimente");

  const card = page.getByRole("heading", { name: "Eveniment viitor" });
  await expect(card).toBeVisible();
  const rendered = await watchRender(card);
  await page.getByRole("button", { name: "Viitoare", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Eveniment trecut" })).toHaveCount(0);
  expect(await rendered()).toBe(false);
  await page.getByRole("button", { name: "Toate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Eveniment trecut" })).toBeVisible();
  expect(await rendered()).toBe(false);
});

test("render efficiency: searching the FAQ keeps open answers without rendering them again", async ({ page }) => {
  const faq = (id: number, question: string) => ({
    id,
    question,
    answer: `Răspunsul ${id}.`,
    category: "bex",
    sort_order: id,
    updated_at: DATE,
  });
  await stubApi(page, () => [faq(1, "Cine conduce consiliul?"), faq(2, "Când sunt alegerile?")]);
  await page.goto("/intrebari-frecvente");

  const question = page.getByRole("button", { name: "Cine conduce consiliul?" });
  await question.click();
  await expect(question).toHaveAttribute("aria-expanded", "true");
  const rendered = await watchRender(question);

  await page.getByRole("searchbox").fill("conduce");
  await expect(page.getByRole("button", { name: "Când sunt alegerile?" })).toHaveCount(0);
  expect(await rendered()).toBe(false);
  await expect(page.getByText("Răspunsul 1.")).toBeVisible();

  await question.click();
  await expect(question).toHaveAttribute("aria-expanded", "false");
  expect(await rendered()).toBe(true);
});

test("render efficiency: a document preview renders only its own card", async ({ page }) => {
  const document = (id: number) => ({
    id,
    title: `Document ${id}`,
    category: "Regulamente",
    file_url: `https://example.com/document-${id}.pdf`,
    file_name: `document-${id}.pdf`,
    description: null,
    published_at: DATE,
    is_public: true,
  });
  await page.route("https://example.com/**", (route) => route.abort());
  await stubApi(page, () => ({
    ...feedPage([document(1), document(2)]),
    categories: ["Regulamente"],
  }));
  await page.goto("/documente");

  const other = page.getByRole("heading", { name: "Document 2" });
  await expect(other).toBeVisible();
  const rendered = await watchRender(other);
  // Spaces change the box but not the query, so no new answer is involved.
  await page.getByRole("searchbox").pressSequentially("   ");
  expect(await rendered()).toBe(false);
  const first = page.locator("#document-1");
  await first.getByRole("button", { name: "Previzualizează" }).click();
  await expect(first.locator("iframe")).toHaveCount(1);
  expect(await rendered()).toBe(false);
  await first.getByRole("button", { name: "Închide previzualizarea" }).click();
  await expect(first.locator("iframe")).toHaveCount(0);
});

const admin = { username: "ci-admin", display_name: "Membru CI", role: "admin", member_id: null };

test("render efficiency: admin polling renders only what changed and keeps typed text", async ({ page }) => {
  test.setTimeout(60_000);
  let votes = 3;
  let pollRequests = 0;
  let deleted = false;
  const article = {
    ...post(1, "Articol existent"),
    excerpt: null,
    content: "Text.",
    status: "published",
    category: "general",
    tags: [],
  };
  await stubApi(page, (url, route) => {
    const path = url.pathname.replace("/api/v1", "");
    if (path === "/auth/me") return admin;
    if (route.request().method() === "DELETE") {
      deleted = true;
      return {};
    }
    if (path.startsWith("/polls")) {
      pollRequests += 1;
      return [
        poll(1, {
          options: [{ id: 11, text: "Da", vote_count: votes }, { id: 12, text: "Nu", vote_count: 1 }],
        }),
      ];
    }
    if (path.startsWith("/posts")) return deleted ? [] : [article];
    return [];
  });
  // The forms of the articles and documents are opened first, then left hidden.
  await page.goto("/admin#continut");
  const content = page.locator("#continut");
  const documents = await watchRender(content.getByRole("button", { name: "Adaugă document", includeHidden: true }));
  const articles = await watchRender(content.getByRole("button", { name: "Salvează conținutul", includeHidden: true }));
  const menu = page.locator("aside nav");
  await menu.getByRole("link", { name: "Sondaje" }).click();

  const section = page.locator("#sondaje");
  const question = section.getByRole("textbox", { name: "Întrebare" }).first();
  await question.fill("Text nesalvat");
  await expect(section).toContainText("3 (75%)");
  const heading = await watchRender(section.getByRole("heading", { name: "Sondaje" }));

  const seen = pollRequests;
  await expect.poll(() => pollRequests, { timeout: 20_000 }).toBeGreaterThanOrEqual(seen + 2);
  expect(await heading()).toBe(false);

  votes = 9;
  await expect(section).toContainText("9 (90%)", { timeout: 10_000 });
  expect(await heading()).toBe(true);
  await expect(question).toHaveValue("Text nesalvat");

  expect(await documents()).toBe(false);
  expect(await articles()).toBe(false);

  // The memoised list still reloads after its own actions.
  await menu.getByRole("link", { name: "Conținut site" }).click();
  page.on("dialog", (dialog) => void dialog.accept());
  await content.getByRole("button", { name: "Șterge", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Articolul a fost șters." })).toBeVisible();
  await expect(content.getByText("Articol existent")).toHaveCount(0);
});

test("render efficiency: a new notification does not render the open section again", async ({ page }) => {
  let count = 1;
  const notification = (id: number) => ({
    id,
    title: `Notificare ${id}`,
    message: "Mesaj.",
    details: null,
    priority: "normal",
    href: null,
    read_at: null,
    created_at: DATE,
  });
  await stubApi(page, (url) => {
    const path = url.pathname.replace("/api/v1", "");
    if (path === "/auth/me") return admin;
    if (path.includes("notifications")) {
      return Array.from({ length: count }, (_, index) => notification(index + 1));
    }
    return [];
  });
  await page.goto("/admin#conturi");

  const create = page.getByRole("button", { name: "Creează contul" });
  await expect(create).toBeVisible();
  const badge = page.locator("aside nav").getByRole("link", { name: /Notificări/ });
  await expect(badge).toContainText("1");
  const rendered = await watchRender(create);

  count = 2;
  await expect(badge).toContainText("2", { timeout: 10_000 });
  expect(await rendered()).toBe(false);
});
