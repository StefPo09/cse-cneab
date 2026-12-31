import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";
import jsQR from "jsqr";

const json = (body: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const transparentGif = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");

const pages = [
  { path: "/noutati/noutate-de-distribuit", title: "Noutate de distribuit & aflată" },
  { path: "/rezultate/rezultat-de-distribuit", title: "Rezultat de distribuit" },
  { path: "/evenimente/eveniment-de-distribuit", title: "Eveniment de distribuit" },
];
const eventPath = "/evenimente/eveniment-de-distribuit";
const eventTitle = "Eveniment de distribuit";

/** The public address the build was made with (SITE_URL may differ locally). */
async function siteOrigin(request: APIRequestContext) {
  const robots = await (await request.get("/robots.txt")).text();
  return new URL(robots.match(/Sitemap: (\S+)/)![1]).origin;
}

async function stubBrowser(page: Page) {
  await page.route("**/api/v1/**", (route) => route.fulfill(json([])));
  // A broken image would show its alt text and change the layout being measured.
  await page.route("**/_next/image**", (route) =>
    route.fulfill({ status: 200, contentType: "image/gif", body: transparentGif }),
  );
  await page.route("https://cneab.ro/**", (route) => route.abort());
}

/** Replaces the browser's share sheet and clipboard, which tests cannot read. */
async function fakeSharing(page: Page, share: "works" | "missing" | "cancelled" | "fails", clipboard = true) {
  await page.addInitScript(
    ({ share, clipboard }) => {
      const calls: unknown[] = [];
      Object.assign(window, { sharingCalls: calls });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value:
          share === "missing"
            ? undefined
            : async (data: unknown) => {
                calls.push(data);
                if (share === "cancelled") throw new DOMException("x", "AbortError");
                if (share === "fails") throw new DOMException("x", "NotAllowedError");
              },
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: clipboard
          ? { writeText: async (text: string) => void calls.push(text) }
          : undefined,
      });
    },
    { share, clipboard },
  );
}

const sharingCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { sharingCalls: unknown[] }).sharingCalls);

const actions = (page: Page) => page.getByRole("group", { name: "Distribuie pagina" });

for (const { path, title } of pages) {
  test(`sharing: ${path} shares its own title and canonical address`, async ({ page, request }) => {
    const url = `${await siteOrigin(request)}${path}`;
    await stubBrowser(page);
    await fakeSharing(page, "works");
    // Tracking parameters on the visited address must not be passed on.
    await page.goto(`${path}?utm_source=test`);

    await actions(page).getByRole("button", { name: "Distribuie" }).click();
    await actions(page).getByRole("button", { name: "Copiază linkul" }).click();
    await expect(actions(page).getByRole("status")).toHaveText("Linkul a fost copiat.");
    expect(await sharingCalls(page)).toEqual([{ title, text: title, url }, url]);

    const whatsapp = actions(page).getByRole("link", { name: "Trimite pe WhatsApp" });
    const href = new URL((await whatsapp.getAttribute("href"))!);
    expect(href.origin + href.pathname).toBe("https://wa.me/");
    expect(href.searchParams.get("text")).toBe(`${title}\n${url}`);
    await expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
  });
}

test("sharing: without a share sheet, copying and WhatsApp remain, from the keyboard on a phone", async ({ page }) => {
  await stubBrowser(page);
  await fakeSharing(page, "missing");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(eventPath);

  await expect(actions(page).getByRole("button", { name: "Distribuie" })).toHaveCount(0);
  await expect(actions(page).getByRole("link", { name: "Trimite pe WhatsApp" })).toBeVisible();
  await actions(page).getByRole("button", { name: "Copiază linkul" }).focus();
  await page.keyboard.press("Enter");
  await expect(actions(page).getByRole("status")).toHaveText("Linkul a fost copiat.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("sharing: a failed copy shows the address to copy by hand", async ({ page, request }) => {
  const url = `${await siteOrigin(request)}${eventPath}`;
  await stubBrowser(page);
  await fakeSharing(page, "missing", false);
  await page.goto(eventPath);

  await actions(page).getByRole("button", { name: "Copiază linkul" }).click();
  await expect(actions(page).getByRole("status")).toHaveText(
    `Linkul nu a putut fi copiat. Copiază-l manual: ${url}`,
  );
});

test("sharing: closing the share sheet is silent, a failure is announced", async ({ page }) => {
  await stubBrowser(page);
  for (const [outcome, message] of [
    ["cancelled", ""],
    ["fails", "Distribuirea nu a reușit. Poți copia linkul."],
  ] as const) {
    await fakeSharing(page, outcome);
    await page.goto(eventPath);
    await actions(page).getByRole("button", { name: "Distribuie" }).click();
    await expect.poll(async () => (await sharingCalls(page)).length).toBe(1);
    await expect(actions(page).getByRole("status")).toHaveText(message);
  }
});

test("sharing: crawlers get preview metadata in the served head", async ({ request }) => {
  const site = await siteOrigin(request);
  const logo = `${site}/cse-cneab-logo.png`;
  const cover = "https://cneab.ro/wp/wp-content/uploads/test.jpg";

  for (const [path, image, card] of [
    ["/noutati/noutate-de-distribuit", cover, "summary_large_image"],
    ["/rezultate/rezultat-de-distribuit", logo, "summary"],
    [eventPath, logo, "summary"],
    ["/evenimente/eveniment-cu-imagine-nesigura", logo, "summary"],
  ]) {
    for (const agent of ["facebookexternalhit/1.1", "WhatsApp/2.23", "Twitterbot/1.0"]) {
      const response = await request.get(path, { headers: { "User-Agent": agent } });
      const head = (await response.text()).split("</head>")[0];
      const meta = (name: string) =>
        head.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];
      const label = `${agent} ${path}`;

      expect(head, label).toContain(`<link rel="canonical" href="${site}${path}"`);
      expect(meta("og:url"), label).toBe(`${site}${path}`);
      expect(meta("og:site_name"), label).toBe("Consiliul Școlar al Elevilor CNEAB");
      expect(meta("og:title"), label).toBeTruthy();
      expect(meta("og:description"), label).toBeTruthy();
      expect(meta("og:image"), label).toBe(image);
      expect(meta("og:image:alt"), label).toBe(
        image === cover ? "Elevi în curtea colegiului" : "Sigla oficială CȘE CNEAB",
      );
      expect(meta("twitter:card"), label).toBe(card);
      expect(meta("twitter:title"), label).toBe(meta("og:title"));
      expect(meta("twitter:image"), label).toBe(image);
    }
  }
});

test("sharing: an unpublished page reveals nothing in its metadata", async ({ request }) => {
  const response = await request.get("/evenimente/eveniment-ciorna", {
    headers: { "User-Agent": "facebookexternalhit/1.1" },
  });
  const html = await response.text();
  // Only the site's generic defaults: nothing about the requested item.
  expect(html).toContain('property="og:title" content="Eveniment indisponibil');
  expect(html).not.toContain('property="og:image"');
  expect(html).not.toContain('property="og:url"');
});

/** Reads a QR code from an image the way a phone camera would: from pixels. */
async function decodeQr(page: Page, bytes: Buffer, mime: string) {
  const { data, width, height } = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 500;
    canvas.height = Math.round((500 * image.height) / image.width);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return { data: Array.from(pixels.data), width: canvas.width, height: canvas.height };
  }, `data:${mime};base64,${bytes.toString("base64")}`);
  return jsQR(new Uint8ClampedArray(data), width, height)?.data;
}

async function downloaded(page: Page, button: string) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: button }).click(),
  ]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

test("sharing: staff download a QR code holding only the event's public address", async ({ page, request }) => {
  const url = `${await siteOrigin(request)}${eventPath}`;
  const event = {
    id: 7,
    slug: "eveniment-de-distribuit",
    title: eventTitle,
    description: "Descriere.",
    location: null,
    starts_at: "2099-01-01T10:00:00",
    ends_at: null,
    cover_image_url: null,
    status: "published",
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(json({ username: "ci", display_name: "CI", role: "secretary", member_id: null }));
    }
    if (path.endsWith("/events")) {
      return route.fulfill(
        json([event, { ...event, id: 8, slug: "ciorna", title: "Ciornă", status: "draft" }]),
      );
    }
    return route.fulfill(json([]));
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin#evenimente");

  // The draft has no public page, so only the published event offers a code.
  await expect(page.getByText("Cod QR", { exact: true })).toHaveCount(1);
  await page.getByText("Cod QR", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("img", { name: `Cod QR către pagina evenimentului ${eventTitle}` })).toBeVisible();

  // The panel opens inside the row, so it stays on a phone screen.
  const box = (await page.getByRole("img", { name: /Cod QR/ }).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);

  const svg = await downloaded(page, "Descarcă SVG");
  expect(svg.name).toBe("eveniment-de-distribuit-qr.svg");
  const markup = svg.bytes.toString("utf-8");
  expect(markup).toContain(eventTitle);
  // Readable form of the address, possibly split over two lines.
  const text = [...markup.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join("");
  expect(text).toContain(url.replace(/^https?:\/\//, ""));
  expect(await decodeQr(page, svg.bytes, "image/svg+xml")).toBe(url);

  const png = await downloaded(page, "Descarcă PNG");
  expect(png.name).toBe("eveniment-de-distribuit-qr.png");
  expect(png.bytes.readUInt32BE(16)).toBe(2000);
  expect(await decodeQr(page, png.bytes, "image/png")).toBe(url);
});
