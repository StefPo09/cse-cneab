/** Server and browser caching of public content (reference/public-caching.md). */
import { expect, test } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";

import { feedPage } from "./feed";
import { CACHE_STUB_URL, CACHE_URL } from "./support/servers";

const STUB = `${CACHE_STUB_URL}/__stub`;

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** Unique, so a retry or a second run never meets an earlier cached copy. */
const unique = (name: string) => `${name}-${Date.now().toString(36)}`;

function article(slug: string, title: string) {
  return {
    id: 1,
    slug,
    title,
    excerpt: null,
    content: "Conținut de test.",
    cover_image_url: null,
    post_type: "news",
    status: "published",
    published_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function event(slug: string, title: string) {
  return {
    id: 1,
    slug,
    title,
    description: "Descriere de test.",
    location: null,
    starts_at: "2099-01-01T10:00:00Z",
    ends_at: null,
    cover_image_url: null,
    status: "published",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

async function stub(request: APIRequestContext, path: string, body: unknown, status = 200) {
  await request.put(STUB, { data: { path, body, status } });
}

function revalidate(request: APIRequestContext, tag: string, session?: string) {
  return request.post(`${CACHE_URL}/revalidare`, {
    data: { tag },
    headers: session ? { Cookie: `cse_admin_session=${session}` } : {},
  });
}

async function expectHeading(page: Page, path: string, title: string) {
  await page.goto(`${CACHE_URL}${path}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

// The server cache is shared by all tests, so those that expire it take turns.
test.describe("caching: server pages", () => {
  test.describe.configure({ mode: "serial" });

  test("caching: an article is reused until staff revalidate it", async ({ page, request }) => {
    const slug = unique("articol");
    await stub(request, `/posts/by-slug/${slug}`, article(slug, "Titlul vechi"));
    await expectHeading(page, `/noutati/${slug}`, "Titlul vechi");

    await stub(request, `/posts/by-slug/${slug}`, article(slug, "Titlul nou"));
    await expectHeading(page, `/noutati/${slug}`, "Titlul vechi");

    // Neither a visitor, nor an account without a staff role, nor one that
    // still has its temporary password may expire the cache.
    expect((await revalidate(request, "posts")).status()).toBe(401);
    for (const session of ["forged", "user", "temporary"]) {
      expect((await revalidate(request, "posts", session)).status(), session).toBe(403);
    }
    expect((await revalidate(request, "users", "admin")).status()).toBe(400);
    await expectHeading(page, `/noutati/${slug}`, "Titlul vechi");

    expect((await revalidate(request, "posts", "admin")).status()).toBe(204);
    await expectHeading(page, `/noutati/${slug}`, "Titlul nou");
  });

  test("caching: publishing and unpublishing reach event pages and the sitemap", async ({
    page,
    request,
  }) => {
    const slug = unique("eveniment");
    const path = `/evenimente/${slug}`;

    // Asked for before it was published: the "missing" answer is cached too.
    await page.goto(`${CACHE_URL}${path}`);
    await expect(page.getByRole("heading", { name: "Eveniment de cache" })).toHaveCount(0);
    expect(await (await request.get(`${CACHE_URL}/sitemap.xml`)).text()).not.toContain(slug);

    await stub(request, `/events/by-slug/${slug}`, event(slug, "Eveniment de cache"));
    await stub(request, "/events/feed", feedPage([event(slug, "Eveniment de cache")]));
    expect((await revalidate(request, "events", "admin")).status()).toBe(204);
    await expectHeading(page, path, "Eveniment de cache");
    expect(await (await request.get(`${CACHE_URL}/sitemap.xml`)).text()).toContain(slug);

    await stub(request, `/events/by-slug/${slug}`, {}, 404);
    await stub(request, "/events/feed", feedPage());
    expect((await revalidate(request, "events", "admin")).status()).toBe(204);
    await page.goto(`${CACHE_URL}${path}`);
    await expect(page.getByRole("heading", { name: "Eveniment de cache" })).toHaveCount(0);
    expect(await (await request.get(`${CACHE_URL}/sitemap.xml`)).text()).not.toContain(slug);
  });

  test("caching: server-rendered documents and presentation are reused until revalidated", async ({
    request,
  }) => {
    const html = async (path: string) => (await request.get(`${CACHE_URL}${path}`)).text();
    const shared = (title: string) => ({
      ...feedPage([{
        id: 1,
        title,
        description: null,
        category: "Regulamente",
        file_url: "https://example.com/a.pdf",
        file_name: null,
        is_public: true,
        published_at: "2026-01-01T00:00:00Z",
      }]),
      categories: ["Regulamente"],
    });
    const presentation = (title: string) => ({
      title,
      description: "Descriere de test.",
      updated_at: "2026-01-01T00:00:00Z",
    });

    const questions = (question: string) => [
      {
        id: 1,
        question,
        answer: "Răspuns de test.",
        category: "about",
        display_order: 0,
        status: "published",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    for (const [tag, path, api, body] of [
      ["faq", "/intrebari-frecvente", "/faq", questions],
      ["documents", "/documente", "/documents/feed", shared],
      ["team-presentation", "/echipa", "/team-presentation", presentation],
    ] as const) {
      const first = unique(`vechi-${tag}`);
      const second = unique(`nou-${tag}`);

      // A failure is not kept: the next visit asks the API again.
      await stub(request, api, {}, 500);
      expect(await html(path)).not.toContain(first);
      await stub(request, api, body(first));
      expect(await html(path)).toContain(first);

      await stub(request, api, body(second));
      expect(await html(path), tag).toContain(first);
      expect((await revalidate(request, tag, "admin")).status()).toBe(204);
      expect(await html(path), tag).toContain(second);
    }
  });
});

test("caching: a failed answer is not kept", async ({ page, request }) => {
  const slug = unique("indisponibil");
  await stub(request, `/posts/by-slug/${slug}`, {}, 500);
  await page.goto(`${CACHE_URL}/noutati/${slug}`);
  await expect(page.getByRole("heading", { name: "Articol revenit" })).toHaveCount(0);

  await stub(request, `/posts/by-slug/${slug}`, article(slug, "Articol revenit"));
  await expectHeading(page, `/noutati/${slug}`, "Articol revenit");
});

test("caching: the server never forwards a visitor's session", async ({
  page,
  request,
}) => {
  const slug = unique("fara-sesiune");
  await stub(request, `/posts/by-slug/${slug}`, article(slug, "Articol public"));
  await page.context().addCookies([
    { name: "cse_admin_session", value: "admin", url: CACHE_URL },
  ]);
  await expectHeading(page, `/noutati/${slug}`, "Articol public");

  const seen = (await (await request.get(STUB)).json()) as { path: string; cookie: string }[];
  const mine = seen.filter((entry) => entry.path === `/posts/by-slug/${slug}`);
  expect(mine.length).toBeGreaterThan(0);
  expect(mine.every((entry) => entry.cookie === "")).toBeTruthy();
});

test("caching: public lists may use the browser cache, votes and the panel may not", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch;
    const modes: Record<string, string> = {};
    Object.assign(window, { cacheModes: modes });
    window.fetch = (input, init) => {
      modes[String(input).split("?")[0]] = init?.cache ?? "default";
      return original(input, init);
    };
  });
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(
      route.request().url().includes("/auth/me") ? json({}, 401) : json([]),
    ),
  );
  const modeOf = async (path: string, url: string) => {
    await page.goto(path);
    const read = () =>
      page.evaluate(
        (key) => (window as unknown as { cacheModes: Record<string, string> }).cacheModes[key],
        url,
      );
    await expect.poll(read).toBeTruthy();
    return read();
  };

  expect(await modeOf("/noutati", "/api/v1/posts/feed")).toBe("default");
  expect(await modeOf("/evenimente", "/api/v1/events/feed")).toBe("default");
  expect(await modeOf("/documente", "/api/v1/documents/feed")).toBe("default");
  expect(await modeOf("/intrebari-frecvente", "/api/v1/faq")).toBe("default");
  expect(await modeOf("/echipa", "/api/v1/team-members")).toBe("default");
  expect(await modeOf("/echipa", "/api/v1/team-presentation")).toBe("default");
  expect(await modeOf("/cautare?q=test", "/api/v1/search")).toBe("default");
  expect(await modeOf("/sondaje", "/api/v1/polls")).toBe("no-store");
  expect(await modeOf("/admin", "/api/v1/auth/me")).toBe("no-store");
});

test("caching: only a change the API accepted expires the cache", async ({ page }) => {
  const revalidated: unknown[] = [];
  let accept = false;
  await page.route("**/revalidare", (route) => {
    revalidated.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me") {
      return route.fulfill(
        json({ username: "admin", display_name: "Admin", role: "admin", member_id: null }),
      );
    }
    if (route.request().method() === "DELETE") {
      return route.fulfill(
        accept ? { status: 204 } : json({ detail: "Ștergerea a fost refuzată." }, 409),
      );
    }
    if (path === "/team-presentation") {
      return route.fulfill(
        json({ title: "Titlu", description: "Text", updated_at: "2026-01-01T00:00:00Z" }),
      );
    }
    return route.fulfill(json(path === "/events" ? [event("de-sters", "De șters")] : []));
  });
  page.on("dialog", (dialog) => void dialog.accept());

  await page.goto("/admin#evenimente");
  const remove = page.getByRole("button", { name: /Șterge/ }).first();
  await remove.click();
  await expect(page.getByText("Ștergerea a fost refuzată.")).toBeVisible();
  expect(revalidated).toEqual([]);

  accept = true;
  await remove.click();
  await expect.poll(() => revalidated).toEqual([{ tag: "events" }]);

  await page.goto("/admin#echipa");
  await page.getByRole("button", { name: "Salvează prezentarea" }).click();
  await expect.poll(() => revalidated).toEqual([{ tag: "events" }, { tag: "team-presentation" }]);
});
