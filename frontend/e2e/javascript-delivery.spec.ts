/** What JavaScript visitors are made to download, measured on the production build. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Addresses and calls that only signing in and the admin panel need. They are
// text in the built files, so minifying does not hide them.
const STAFF_CODE = [
  "/auth/login",
  "/auth/password/reset",
  "/security/two-factor",
  "/users/two-factor",
  "navigator.credentials",
];

const publicPages = [
  "/",
  "/noutati",
  "/rezultate",
  "/evenimente",
  "/documente",
  "/echipa",
  "/echipa/1",
  "/sondaje",
  "/intrebari-frecvente",
  "/implica-te",
  "/contact",
  "/confidentialitate",
  "/cautare",
  "/noutati/noutate-de-distribuit",
  "/evenimente/eveniment-de-distribuit",
];

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** `role` is who is signed in; without one the visitor is anonymous. */
async function stubApi(page: Page, role?: string) {
  await page.route("**/api/v1/**", (route) => {
    if (!new URL(route.request().url()).pathname.endsWith("/auth/me")) {
      return route.fulfill(json({ detail: "Indisponibil." }, 503));
    }
    return route.fulfill(
      role
        ? json({ username: role, display_name: role, role, member_id: null })
        : json({ detail: "Sesiune invalidă." }, 401),
    );
  });
}

/** Visits a page as a reader would, so that links in view are prefetched too. */
async function downloadedScripts(page: Page, path: string) {
  const scripts: { url: string; body: Promise<string> }[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.endsWith(".js")) {
      scripts.push({ url: response.url(), body: response.text() });
    }
  });
  await page.goto(path, { waitUntil: "networkidle" });
  // Menus hide their links until opened.
  await page.evaluate(() => {
    for (const menu of document.querySelectorAll("details")) menu.open = true;
  });
  for (let step = 0; step < 12; step += 1) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(100);
  }
  await page.waitForLoadState("networkidle");
  return Promise.all(scripts.map(async ({ url, body }) => ({ url, text: await body })));
}

test("public pages download no staff code, also after their links come into view", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const found: string[] = [];
  for (const path of publicPages) {
    const page = await browser.newPage({ baseURL });
    await stubApi(page);
    const scripts = await downloadedScripts(page, path);
    expect(scripts.length, path).toBeGreaterThan(0);
    for (const { url, text } of scripts) {
      // Nothing from other sites, and not the address of the backend.
      expect(url.startsWith(`${baseURL}/_next/`), url).toBe(true);
      expect(text, url).not.toContain("127.0.0.1:8000");
      for (const marker of STAFF_CODE) {
        if (text.includes(marker)) found.push(`${path} downloads ${marker}`);
      }
    }
    await page.close();
  }
  expect(found).toEqual([]);
});

// Without this the test above would still pass if the markers stopped matching.
test("the staff code is still delivered to the sign-in page", async ({ page }) => {
  await stubApi(page);
  const code = (await downloadedScripts(page, "/admin/login")).map(({ text }) => text).join("\n");
  for (const marker of STAFF_CODE) expect(code).toContain(marker);
});

for (const [role, label, buttons] of [
  ["admin", "staff", 1],
  ["user", "accounts without a staff role", 0],
  [undefined, "anonymous visitors", 0],
] as const) {
  test(`install button and service worker for ${label}`, async ({ page }) => {
    await stubApi(page, role);
    const signedIn = page.waitForResponse("**/api/v1/auth/me");
    await page.goto("/confidentialitate");
    await signedIn;

    const button = page.getByRole("button", { name: /Instalează aplicația/ });
    const offer = () =>
      page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })));
    const workers = () =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);

    await offer();
    await expect(button).toHaveCount(buttons);
    await expect.poll(workers).toBe(buttons);
  });
}
