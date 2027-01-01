import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { feedPage } from "./feed";
import { DETAIL_STUB_URL, SSR_URL, STUB_URL } from "./support/servers";

// Far from Romania, so a date that depends on the zone would break hydration.
test.use({ timezoneId: "Pacific/Auckland" });

/** Collects data requests sent by the browser and anything React complains about. */
function watch(page: Page) {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    // The install prompt asks who is signed in; that is not public content.
    if (pathname.startsWith("/api/v1/") && !pathname.startsWith("/api/v1/auth/")) {
      requests.push(pathname);
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|react\.dev\/errors/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  return { requests, errors };
}

const pages = [
  { path: "/", shown: ["Noutate de pe server", "Eveniment viitor de pe server", "Membru de pe server", "Întrebare de pe server?"] },
  { path: "/noutati", shown: ["Noutate de pe server", "2 ianuarie 2026"] },
  { path: "/rezultate", shown: ["Rezultat de pe server"] },
  { path: "/evenimente", shown: ["Eveniment viitor de pe server", "Eveniment trecut de pe server"] },
  { path: "/echipa", shown: ["Membru de pe server", "Prezentare de pe server"] },
  { path: "/echipa/1", shown: ["Biografie de pe server."] },
  { path: "/documente", shown: ["Regulament de pe server", "5 martie 2026"] },
  { path: "/intrebari-frecvente", shown: ["Întrebare de pe server?"] },
];

for (const { path: route, shown } of pages) {
  test(`server rendering: ${route} arrives with its content and asks for nothing more`, async ({ page, request }) => {
    const html = await (await request.get(`${SSR_URL}${route}`)).text();
    for (const text of shown) expect(html).toContain(text);

    const seen = watch(page);
    await page.goto(`${SSR_URL}${route}`);
    await page.waitForLoadState("networkidle");

    for (const text of shown) {
      await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
    }
    await expect(page.locator(".skeleton")).toHaveCount(0);
    expect(seen.requests).toEqual([]);
    expect(seen.errors).toEqual([]);
  });
}

test("server rendering: only search and category filters ask the server again", async ({ page }) => {
  const seen = watch(page);
  const asked: string[] = [];
  await page.route("**/api/v1/**/feed?**", (route) => {
    const url = new URL(route.request().url());
    asked.push(`${url.pathname}${url.search}`);
    const posts = url.pathname.endsWith("/posts/feed");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        feedPage(
          posts
            ? [{ id: 2, slug: "articol-2", title: "Alt articol (news)", summary: "Rezumat.", post_type: "news", published_at: "2026-01-01T00:00:00", created_at: "2026-01-01T00:00:00" }]
            : [{ id: 2, title: "Raport de pe server", category: "Rapoarte", file_url: "https://example.com/fisier.pdf", published_at: "2026-03-05T12:00:00" }],
        ),
      ),
    });
  });

  await page.goto(`${SSR_URL}/noutati`);
  await page.getByLabel("Caută în noutăți").fill("alt articol");
  await expect(page.getByRole("heading", { name: "Noutate de pe server" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Alt articol (news)" })).toBeVisible();

  await page.goto(`${SSR_URL}/evenimente`);
  await page.getByRole("button", { name: "Trecute" }).click();
  await expect(page.getByRole("heading", { name: "Eveniment trecut de pe server" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Eveniment viitor de pe server" })).toHaveCount(0);

  await page.goto(`${SSR_URL}/documente`);
  await page.getByRole("button", { name: "Rapoarte" }).click();
  await expect(page.getByRole("heading", { name: "Regulament de pe server" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Raport de pe server" })).toBeVisible();

  expect(asked).toEqual([
    "/api/v1/posts/feed?type=news&q=alt+articol",
    "/api/v1/documents/feed?category=Rapoarte",
  ]);
  expect(seen.requests).toEqual(["/api/v1/posts/feed", "/api/v1/documents/feed"]);
  expect(seen.errors).toEqual([]);
});

test("server rendering: a linked question opens on the page from the server", async ({ page }) => {
  const seen = watch(page);
  await page.goto(`${SSR_URL}/intrebari-frecvente#faq-1`);

  await expect(page.getByRole("button", { name: "Întrebare de pe server?" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Răspuns de pe server.")).toBeVisible();
  await expect(page.getByText("Actualizat la 1 ianuarie 2026")).toBeVisible();
  expect(seen.requests).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test("server rendering: coming back to a page loads fresh data", async ({ page }) => {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(feedPage()),
    }),
  );
  const seen = watch(page);
  await page.goto(`${SSR_URL}/noutati`);
  await expect(page.getByRole("heading", { name: "Noutate de pe server" })).toBeVisible();
  expect(seen.requests).toEqual([]);

  await page.getByRole("link", { name: "← Înapoi la pagina principală" }).click();
  await expect(page).toHaveURL(`${SSR_URL}/`);
  await page.goBack();

  await expect(page.getByText("Momentan nu sunt noutăți publicate")).toBeVisible();
  expect(seen.requests).toContain("/api/v1/posts/feed");
});

test("server rendering: the visitor's cookies never reach the public reads", async ({ page, context, request }) => {
  const marker = "cookie-de-sesiune-care-nu-pleaca";
  await context.addCookies([{ name: "cse_session", value: marker, url: SSR_URL }]);
  await page.goto(`${SSR_URL}/noutati`);
  await expect(page.getByRole("heading", { name: "Noutate de pe server" })).toBeVisible();
  await expect(page.getByText("CIORNĂ SECRETĂ")).toHaveCount(0);

  const log: { path: string; headers: Record<string, string> }[] = await (
    await request.get(`${STUB_URL}/__requests`)
  ).json();
  expect(log.length).toBeGreaterThan(0);
  expect(JSON.stringify(log)).not.toContain(marker);
  expect(log.filter((entry) => entry.headers.cookie || entry.headers.authorization)).toEqual([]);
});

test("server rendering: polls are left to the browser, which knows who voted", async ({ request }) => {
  const html = await (await request.get(`${SSR_URL}/sondaje`)).text();
  expect(html).toContain("Se încarcă sondajele...");

  const log: { path: string }[] = await (await request.get(`${STUB_URL}/__requests`)).json();
  expect(log.filter((entry) => entry.path.startsWith("/api/v1/polls"))).toEqual([]);
});

test("server rendering: without data from the backend the browser loads it", async ({ page, request }) => {
  const response = await request.get("/noutati");
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain("Se încarcă noutățile...");

  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
  );
  await page.goto("/noutati");
  await expect(page.getByText("Noutățile nu sunt disponibile")).toBeVisible();
  await expect(page.getByRole("button", { name: "Încearcă din nou" })).toBeVisible();
});

for (const [id, failure] of [["500", "fails"], ["999", "never answers"]]) {
  test(`server rendering: a backend that ${failure} leaves a working page`, async ({ page }) => {
    await page.route("**/api/v1/**", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page.goto(`${SSR_URL}/echipa/${id}`);
    await expect(page.getByRole("heading", { name: "Profilul nu este disponibil" })).toBeVisible();
  });
}

test("server rendering: the backend address stays out of the browser bundles", () => {
  const root = path.join(process.cwd(), ".next", "static");
  const scripts = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".js"),
  );
  expect(scripts.length).toBeGreaterThan(0);
  const bundles = scripts.map((file) => readFileSync(path.join(root, file), "utf8")).join("\n");

  for (const secret of ["BACKEND_URL", "127.0.0.1:8000", STUB_URL, DETAIL_STUB_URL]) {
    expect(bundles).not.toContain(secret);
  }
});
