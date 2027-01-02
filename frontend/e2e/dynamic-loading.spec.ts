import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";

const post = {
  id: 1,
  slug: "articol-de-test",
  title: "Articol de test",
  summary: "Rezumat de test.",
  cover_image_url: "https://cneab.ro/wp/wp-content/uploads/test.jpg",
  post_type: "news",
  published_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

const event = {
  id: 1,
  slug: "eveniment-de-test",
  title: "Eveniment de test",
  summary: "Descriere de test.",
  description: "Descriere de test.",
  location: null,
  starts_at: "2099-01-01T10:00:00Z",
  ends_at: null,
  cover_image_url: null,
  status: "published",
};

const member = {
  id: 1,
  name: "Membru de test",
  position: "Președinte",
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

const poll = {
  id: 1,
  question: "Întrebare de test?",
  description: null,
  status: "open",
  opens_at: null,
  closes_at: null,
  has_voted: false,
  voted_option_id: null,
  options: [
    { id: 1, text: "Da", vote_count: 0 },
    { id: 2, text: "Nu", vote_count: 0 },
  ],
};

const sharedDocument = {
  id: 1,
  title: "Document de test",
  description: null,
  category: "Regulamente",
  file_url: "https://example.com/regulament.txt",
  file_name: "regulament.txt",
  is_public: true,
  published_at: "2026-01-01T00:00:00Z",
};

const faq = {
  id: 1,
  question: "Întrebare frecventă de test?",
  answer: "Răspuns de test.",
  category: "about",
  display_order: 0,
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** Keeps answers back until the test lets them go. */
function gate() {
  let release = () => {};
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release };
}

/**
 * Waits until the server's skeleton has been replaced by the component's own;
 * measuring the one about to be removed gives nothing.
 */
const streamed = (page: Page) =>
  expect(page.locator('template[id^="B:"]')).toHaveCount(0);

test.beforeEach(async ({ page }) => {
  await page.route("**/_next/image**", (route) => route.abort());
});

/** News, events and documents are read page by page; the rest are plain lists. */
const answerFor = (api: string, items: unknown[]) =>
  api.endsWith("/feed") ? feedPage(items) : items;

const publicLists = [
  { path: "/noutati", api: "posts/feed", label: "Se încarcă noutățile...", items: [post], shown: "Articol de test", empty: "Momentan nu sunt noutăți publicate", failed: "Noutățile nu sunt disponibile" },
  { path: "/rezultate", api: "posts/feed", label: "Se încarcă rezultatele...", items: [{ ...post, post_type: "impact" }], shown: "Articol de test", empty: "Rezultatele proiectelor vor apărea", failed: "Rezultatele nu sunt disponibile" },
  { path: "/evenimente", api: "events/feed", label: "Se încarcă evenimentele...", items: [event], shown: "Eveniment de test", empty: "Momentan nu există evenimente publicate", failed: "Nu am putut încărca evenimentele" },
  { path: "/echipa", api: "team-members", label: "Se încarcă echipa...", items: [member], shown: "Membru de test", empty: "vor fi prezentați aici în curând", failed: "Echipa nu este disponibilă" },
  { path: "/documente", api: "documents/feed", label: "Se încarcă documentele...", items: [sharedDocument], shown: "Document de test", empty: "Momentan nu sunt documente publicate", failed: "Documentele nu au putut fi încărcate" },
  { path: "/sondaje", api: "polls", label: "Se încarcă sondajele...", items: [poll], shown: "Întrebare de test?", empty: "Momentan nu există sondaje deschise", failed: "Sondajele nu au putut fi încărcate" },
  { path: "/intrebari-frecvente", api: "faq", label: "Se încarcă întrebările...", items: [faq], shown: "Întrebare frecventă de test?", empty: "Momentan nu sunt întrebări publicate", failed: "Întrebările nu au putut fi încărcate" },
];

for (const list of publicLists) {
  test(`loading: ${list.path} shows a skeleton, then its content`, async ({ page }) => {
    const answer = gate();
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      if (!url.pathname.endsWith(`/${list.api}`)) {
        return route.fulfill(json({}, 404));
      }
      await answer.opened;
      // The events page asks for past events separately; there are none here.
      const items = url.searchParams.get("when") === "past" ? [] : list.items;
      return route.fulfill(json(answerFor(list.api, items)));
    });
    await page.goto(list.path);

    await expect(page.getByRole("status").filter({ hasText: list.label })).toHaveCount(1);
    await expect(page.locator(".skeleton").first()).toBeVisible();
    await expect(page.getByText(list.failed)).toHaveCount(0);

    answer.release();
    await expect(page.getByRole("heading", { name: list.shown })).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
  });

  test(`loading: ${list.path} tells an empty list from a failure and retries`, async ({ page }) => {
    let fail = true;
    await page.route("**/api/v1/**", (route) =>
      route.fulfill(
        fail ? json({ detail: "Eroare de test." }, 500) : json(answerFor(list.api, [])),
      ),
    );
    await page.goto(list.path);

    await expect(page.getByText(list.failed)).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);

    fail = false;
    await page.getByRole("button", { name: "Încearcă din nou" }).click();
    await expect(page.getByText(list.empty)).toBeVisible();
    await expect(page.locator(".skeleton")).toHaveCount(0);
  });
}

test("loading: homepage news do not wait for events", async ({ page }) => {
  const events = gate();
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/posts/feed")) return route.fulfill(json(feedPage([post])));
    if (path.endsWith("/events/feed")) {
      await events.opened;
      return route.fulfill(json(feedPage([event])));
    }
    return route.fulfill(json([]));
  });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Articol de test" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Se încarcă activitățile..." })).toHaveCount(1);

  events.release();
  await expect(page.getByRole("heading", { name: "Eveniment de test" })).toBeVisible();
});

test("loading: a member profile shows a skeleton and can be retried", async ({ page }) => {
  const answer = gate();
  let fail = true;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.endsWith("/team-members/1")) return route.fulfill(json({}, 404));
    await answer.opened;
    return route.fulfill(fail ? json({}, 500) : json(member));
  });
  await page.goto("/echipa/1");

  await expect(page.getByRole("status").filter({ hasText: "Se încarcă profilul..." })).toHaveCount(1);
  answer.release();
  await expect(page.getByRole("heading", { name: "Profilul nu este disponibil" })).toBeVisible();

  fail = false;
  await page.getByRole("button", { name: "Încearcă din nou" }).click();
  await expect(page.getByRole("heading", { name: "Membru de test" })).toBeVisible();
});

for (const motion of ["no-preference", "reduce"] as const) {
  test(`loading: the skeleton shimmer follows the motion preference (${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const answer = gate();
    await page.route("**/api/v1/**", async (route) => {
      await answer.opened;
      return route.fulfill(json(feedPage()));
    });
    await page.goto("/noutati");
    await streamed(page);

    const shimmer = await page
      .locator(".skeleton")
      .first()
      .evaluate((element) => getComputedStyle(element, "::after").animationName);
    expect(shimmer).toBe(motion === "reduce" ? "none" : "shimmer");
    answer.release();
  });
}

test("loading: the news skeleton has the shape of the loaded cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const answer = gate();
  await page.route("**/api/v1/**", async (route) => {
    await answer.opened;
    return route.fulfill(
      json(feedPage([post, { ...post, id: 2, slug: "al-doilea" }, { ...post, id: 3, slug: "al-treilea" }])),
    );
  });
  await page.goto("/noutati");
  await streamed(page);

  const skeletonImage = page.locator(".brand-card .skeleton.aspect-video").first();
  const placeholder = await skeletonImage.boundingBox();
  answer.release();
  const image = page.locator("article.brand-card .aspect-video").first();
  await expect(image).toBeVisible();
  const loaded = await image.boundingBox();

  expect(placeholder).not.toBeNull();
  expect(Math.abs(loaded!.width - placeholder!.width)).toBeLessThan(2);
  expect(Math.abs(loaded!.height - placeholder!.height)).toBeLessThan(2);
});

// ---------------------------------------------------------------- admin panel

const complaint = {
  id: 1,
  category: "sesizare",
  message: "Mesajul sesizării de test.",
  name: "Elev de test",
  email: null,
  phone: null,
  status: "new",
  created_at: "2026-01-01T00:00:00Z",
};

const notification = {
  id: 1,
  title: "Sesizare nouă de test",
  message: "A fost trimisă o sesizare.",
  details: null,
  kind: "info",
  priority: "normal",
  href: "/admin#sesizari",
  created_at: "2026-01-01T00:00:00Z",
  read_at: null,
};

type AdminStub = {
  role?: string;
  /** Answers a path instead of the default empty one. */
  answers?: Record<string, () => unknown>;
  /** Holds back the answer for a path. */
  holds?: Record<string, Promise<void>>;
  status?: Record<string, number>;
};

/** Stands in for the API and records every request the panel sends. */
async function stubAdmin(page: Page, options: AdminStub = {}) {
  const requested: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1", "");
    requested.push(path);
    await options.holds?.[path];
    const status = options.status?.[path];
    if (status) return route.fulfill(json({ detail: "Sesiune invalidă." }, status));
    if (options.answers?.[path]) return route.fulfill(json(options.answers[path]()));
    if (path === "/auth/me") {
      return route.fulfill(
        json({
          username: "ci-admin",
          display_name: "Membru CI",
          role: options.role ?? "admin",
          member_id: null,
          must_change_password: false,
        }),
      );
    }
    if (path === "/notifications") return route.fulfill(json([notification]));
    if (path === "/feedback") return route.fulfill(json([complaint]));
    if (path === "/team-presentation") {
      return route.fulfill(
        json({ title: "CȘE", description: "Test.", updated_at: "2026-01-01T00:00:00Z" }),
      );
    }
    if (path === "/emails") {
      return route.fulfill(json({ problem: null, deliveries: [], without_address: [] }));
    }
    if (path === "/monitoring") {
      return route.fulfill(
        json({
          generated_at: "2026-01-01T00:00:00Z", days: 7, release: "", alerts: [],
          requests: 0, server_errors: 0, database_locked: 0,
          email: {
            pending: 0, retrying: 0, failed: 0, overdue: 0, oldest_pending_minutes: null,
            retries_in_period: 0, failures_in_period: 0,
          },
          routes: [], vitals: [], trend: [],
        }),
      );
    }
    return route.fulfill(json([]));
  });
  /** Data requests only; the session and the install prompt ask for /auth/me. */
  const data = () => [...new Set(requested.filter((path) => path !== "/auth/me"))].sort();
  return { requested, data };
}

const menuLink = (page: Page, name: string) =>
  page.locator("aside nav").getByRole("link", { name });

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

test("loading: opening the panel asks only for notifications", async ({ page }) => {
  const api = await stubAdmin(page);
  await page.goto("/admin");

  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(api.data()).toEqual(["/notifications"]);

  await menuLink(page, "E-mailuri").click();
  await expect(page.getByText("Nu există e-mailuri în așteptare")).toBeVisible();
  expect(api.data()).toEqual(["/emails", "/notifications"]);
});

test("loading: hovering a menu link fetches no data", async ({ page }) => {
  const api = await stubAdmin(page);
  await page.goto("/admin");
  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();

  await menuLink(page, "Conturi").hover();
  await page.waitForLoadState("networkidle");
  expect(api.data()).toEqual(["/notifications"]);
});

test("loading: hash links, refresh, back and notification links open sections", async ({ page }) => {
  await stubAdmin(page);
  await page.goto("/admin#evenimente");
  await expect(heading(page, "Evenimente")).toBeVisible();
  await expect(menuLink(page, "Evenimente")).toHaveAttribute("aria-current", "page");

  await page.reload();
  await expect(heading(page, "Evenimente")).toBeVisible();

  await menuLink(page, "Notificări").click();
  await page.getByRole("link", { name: "Sesizare nouă de test" }).click();
  await expect(page.getByText("Mesajul sesizării de test.")).toBeVisible();
  await expect(page.locator("#notificari")).toBeHidden();

  await page.goBack();
  await expect(page.locator("#notificari")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Evenimente")).toBeVisible();
});

test("loading: a section the role may not open falls back to notifications", async ({ page }) => {
  const api = await stubAdmin(page, { role: "vice_president" });
  await page.goto("/admin#conturi");

  await expect(page.locator("#notificari")).toBeVisible();
  await expect(page.locator("#conturi")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(api.data()).toEqual(["/notifications"]);
});

test("loading: a slow section shows a skeleton and never spills into another", async ({ page }) => {
  const events = gate();
  await stubAdmin(page, {
    holds: { "/events": events.opened },
    answers: { "/events": () => [event] },
  });
  await page.goto("/admin#evenimente");

  await expect(page.getByRole("status").filter({ hasText: "Se încarcă evenimentele..." })).toHaveCount(1);
  await expect(page.getByText("Nu există evenimente publicate.")).toHaveCount(0);

  await menuLink(page, "Sesizări").click();
  await expect(page.getByText("Mesajul sesizării de test.")).toBeVisible();
  events.release();
  await expect(page.getByText("Eveniment de test")).toBeHidden();

  await menuLink(page, "Evenimente").click();
  await expect(page.getByText("Eveniment de test")).toBeVisible();
  await expect(page.getByText("Mesajul sesizării de test.")).toBeHidden();
});

test("loading: typed text survives switching sections", async ({ page }) => {
  await stubAdmin(page);
  await page.goto("/admin#evenimente");

  await page.getByLabel("Titlul evenimentului").fill("Ciornă nesalvată");
  await menuLink(page, "Sesizări").click();
  await expect(page.getByText("Mesajul sesizării de test.")).toBeVisible();
  await menuLink(page, "Evenimente").click();

  await expect(page.getByLabel("Titlul evenimentului")).toHaveValue("Ciornă nesalvată");
});

test("loading: polls are only refreshed while their section is open", async ({ page }) => {
  await page.clock.install();
  const api = await stubAdmin(page);
  const loads = () => api.requested.filter((path) => path === "/polls").length;
  await page.goto("/admin#sondaje");
  await expect(page.getByRole("button", { name: "Creează sondajul" })).toBeVisible();

  const first = loads();
  await page.clock.runFor(5_100);
  await expect.poll(loads).toBeGreaterThan(first);

  await menuLink(page, "Notificări").click();
  await expect(page.locator("#notificari")).toBeVisible();
  const afterLeaving = loads();
  await page.clock.runFor(20_000);
  expect(loads()).toBe(afterLeaving);
});

test("loading: a failed section can be retried", async ({ page }) => {
  const status: Record<string, number> = { "/events": 500 };
  await stubAdmin(page, { status, answers: { "/events": () => [event] } });
  await page.goto("/admin#evenimente");

  await expect(page.getByRole("button", { name: "Încearcă din nou" })).toBeVisible();
  delete status["/events"];
  await page.getByRole("button", { name: "Încearcă din nou" }).click();
  await expect(page.getByText("Eveniment de test")).toBeVisible();
});

test("loading: an expired session removes private content", async ({ page }) => {
  const status: Record<string, number> = {};
  await stubAdmin(page, { status });
  await page.goto("/admin#sesizari");
  await expect(page.getByText("Mesajul sesizării de test.")).toBeVisible();

  status["/events"] = 401;
  status["/auth/me"] = 401;
  await menuLink(page, "Evenimente").click();

  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByText("Mesajul sesizării de test.")).toHaveCount(0);
});

test("loading: a section that cannot be downloaded offers a reload", async ({ page }) => {
  await stubAdmin(page);
  await page.goto("/admin");
  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Every script asked for from now on belongs to a section.
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await menuLink(page, "Conturi").click();

  await expect(page.getByRole("button", { name: "Reîncarcă pagina" })).toBeVisible();
  await expect(menuLink(page, "Notificări")).toBeVisible();
});

test("loading: on a phone the menu leads to the opened section", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const events = gate();
  await stubAdmin(page, { holds: { "/events": events.opened } });
  await page.goto("/admin");
  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();

  await menuLink(page, "Evenimente").click();
  await expect(heading(page, "Evenimente")).toBeInViewport();
  await expect
    .poll(async () => (await page.locator("#evenimente").boundingBox())!.y)
    .toBeLessThan(100);
  events.release();
});

// Each section's code is recognised by a text that only its own component has.
const sectionCode = [
  { id: "sesizari", link: "Sesizări", marker: "Nepotrivită / spam" },
  { id: "evenimente", link: "Evenimente", marker: "Evenimentul a fost adăugat și echipa" },
  { id: "profil", link: "Profilul meu", marker: "Poți edita doar profilul tău" },
  { id: "echipa", link: "Prezentarea BEx", marker: "Ordine de afișare" },
  { id: "sondaje", link: "Sondaje", marker: "Creează sondajul" },
  { id: "continut", link: "Conținut site", marker: "Adaugă document" },
  { id: "conturi", link: "Conturi", marker: "Se încarcă conturile..." },
  { id: "browsere-blocate", link: "Browsere blocate", marker: "Se încarcă browserele blocate..." },
  { id: "emailuri", link: "E-mailuri", marker: "Nu există e-mailuri în așteptare" },
  { id: "monitorizare", link: "Monitorizare", marker: "Experiența vizitatorilor (75%" },
];

/** Keeps the text of every script the page downloads. */
function recordScripts(page: Page) {
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.endsWith(".js")) {
      scripts.push(response.text().catch(() => ""));
    }
  });
  return async () => (await Promise.all(scripts)).join("\n");
}

test("loading: the panel downloads a section's code only when it is needed", async ({ page }) => {
  const downloaded = recordScripts(page);
  await stubAdmin(page, {
    answers: {
      "/auth/me": () => ({
        username: "ci-admin",
        display_name: "Membru CI",
        role: "admin",
        member_id: 1,
        must_change_password: false,
      }),
    },
  });
  await page.goto("/admin");
  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();
  await page.waitForLoadState("networkidle");

  const first = await downloaded();
  for (const { id, marker } of sectionCode) {
    expect(first.includes(marker), `${id} is part of the first load`).toBe(false);
  }

  for (const { id, link, marker } of sectionCode) {
    await menuLink(page, link).click();
    await expect(page.locator(`#${id}`)).toBeVisible();
    // Also proves the marker still exists, so the check above cannot pass empty.
    await expect.poll(async () => (await downloaded()).includes(marker), id).toBe(true);
  }

  await menuLink(page, "Cutia cu idei").click();
  await expect(page.locator("#propuneri")).toBeVisible();
  await menuLink(page, "Parola mea").click();
  await expect(page.locator("#parola")).toBeVisible();
});

test("loading: a role never downloads the administrator's sections", async ({ page }) => {
  const downloaded = recordScripts(page);
  await stubAdmin(page, { role: "vice_president" });
  await page.goto("/admin");
  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();

  for (const [link, id] of [
    ["Sesizări", "sesizari"],
    ["Cutia cu idei", "propuneri"],
    ["Sondaje", "sondaje"],
    ["Parola mea", "parola"],
  ]) {
    await menuLink(page, link).click();
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await page.waitForLoadState("networkidle");

  const code = await downloaded();
  for (const id of ["continut", "conturi", "browsere-blocate", "emailuri"]) {
    const { marker } = sectionCode.find((section) => section.id === id)!;
    expect(code.includes(marker), id).toBe(false);
  }
});

test("loading: reloading after a failed download opens the section", async ({ page }) => {
  await stubAdmin(page);
  await page.goto("/admin");
  await expect(page.getByText("A fost trimisă o sesizare.")).toBeVisible();
  await page.waitForLoadState("networkidle");

  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await menuLink(page, "Conturi").click();
  const reload = page.getByRole("button", { name: "Reîncarcă pagina" });
  await expect(reload).toBeVisible();

  await page.unroute("**/_next/static/**/*.js");
  await reload.click();
  await expect(heading(page, "Conturi")).toBeVisible();
});

test("a closed complaint shows when it will be deleted", async ({ page }) => {
  await stubAdmin(page, {
    answers: {
      "/feedback": () => [
        {
          ...complaint,
          status: "resolved",
          closed_at: "2026-03-10T12:00:00Z",
          delete_after: "2027-03-10T12:00:00Z",
        },
      ],
    },
  });
  await page.goto("/admin#sesizari");

  await expect(page.getByText(/Se șterge automat la .*2027/)).toBeVisible();
});
