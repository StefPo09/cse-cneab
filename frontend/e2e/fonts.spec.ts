import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { feedPage } from "./feed";

const ROMANIAN = "ăâîșț ĂÂÎȘȚ";

async function stubApi(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ json: route.request().url().includes("/feed") ? feedPage() : [] }),
  );
}

/** Every font file the page asks for, in order, repeats included. */
function fontRequests(page: Page) {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") urls.push(request.url());
  });
  return urls;
}

/** The `@font-face` rules of the built stylesheets. */
function fontFaces(page: Page) {
  return page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule) => rule instanceof CSSFontFaceRule)
      .map((rule) => ({
        family: rule.style.getPropertyValue("font-family").replace(/["']/g, ""),
        weight: rule.style.getPropertyValue("font-weight"),
        display: rule.style.getPropertyValue("font-display"),
      })),
  );
}

/** Which fonts the browser really drew an element with, not just what CSS asks for. */
async function paintedFonts(page: Page, selector: string) {
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  await session.detach();
  return fonts;
}

test("pages preload and download only the two Montserrat font files", async ({ page, baseURL }) => {
  for (const path of ["/", "/noutati", "/admin/login"]) {
    const visit = await page.context().newPage();
    await stubApi(visit);
    const requested = fontRequests(visit);
    await visit.goto(path, { waitUntil: "networkidle" });
    await visit.evaluate(() => document.fonts.ready);

    const preloaded = await visit
      .locator('link[rel="preload"][as="font"]')
      .evaluateAll((links) => [...new Set(links.map((link) => (link as HTMLLinkElement).href))]);
    // `latin` and `latin-ext`, and nothing downloaded beyond what was preloaded.
    expect(preloaded, path).toHaveLength(2);
    expect([...requested].sort(), path).toEqual([...preloaded].sort());
    for (const url of requested) {
      expect(url.startsWith(`${baseURL}/_next/static/media/`), url).toBe(true);
    }

    const faces = await fontFaces(visit);
    expect([...new Set(faces.map((face) => face.family))].sort(), path).toEqual([
      "Montserrat",
      "Montserrat Fallback",
    ]);
    const weights = faces.filter((face) => face.family === "Montserrat").map((face) => face.weight);
    expect([...new Set(weights)].sort(), path).toEqual(["600", "700"]);

    const response = await visit.request.get(preloaded[0]);
    expect(response.headers()["cache-control"], path).toContain("immutable");
    await visit.close();
  }
});

test("Romanian diacritics are drawn in Montserrat in headings, text and controls", async ({ page }) => {
  await stubApi(page);
  await page.goto("/");
  await page.evaluate((text) => {
    for (const tag of ["h1", "p", "strong", "button", "label"]) {
      const element = document.createElement(tag);
      element.id = `diacritics-${tag}`;
      element.textContent = text;
      document.body.append(element);
    }
  }, ROMANIAN);
  await page.evaluate(() => document.fonts.ready);

  for (const tag of ["h1", "p", "strong", "button", "label"]) {
    await expect(async () => {
      const fonts = await paintedFonts(page, `#diacritics-${tag}`);
      expect(fonts.length, tag).toBeGreaterThan(0);
      for (const font of fonts) {
        expect(font.isCustomFont, `${tag}: ${font.familyName}`).toBe(true);
        expect(font.familyName, tag).toContain("Montserrat");
      }
    }).toPass();
  }

  // Form fields take the same family, and monospace text needs no download.
  const field = page.locator("#trimite-idee").locator('textarea[name="message"]');
  await expect(field).toHaveCSS("font-family", /Montserrat/);
  const monospace = await page.evaluate(() => {
    const element = document.createElement("code");
    document.body.append(element);
    return getComputedStyle(element).fontFamily;
  });
  expect(monospace).toMatch(/^ui-monospace,/);
});

test("moving between pages downloads no font a second time", async ({ page }) => {
  await stubApi(page);
  const requested = fontRequests(page);
  await page.goto("/noutati", { waitUntil: "networkidle" });
  // Lost by a full page load, so it proves these are client-side navigations.
  await page.evaluate(() => document.body.setAttribute("data-same-document", ""));

  const navigation = page.getByRole("navigation", { name: "Navigare site" });
  for (const [link, path] of [
    ["Rezultate", "/rezultate"],
    ["Implică-te", "/implica-te"],
    ["Rezultate", "/rezultate"],
  ]) {
    await navigation.getByRole("link", { name: link, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.waitForLoadState("networkidle");
  }
  await expect(page.locator("body")).toHaveAttribute("data-same-document", "");

  expect(requested.length).toBeGreaterThan(0);
  expect(new Set(requested).size).toBe(requested.length);
});

test("text stays readable while the web font is still loading", async ({ page }) => {
  await stubApi(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*.woff2", async (route) => {
    await held;
    await route.continue();
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();

  const faces = (await fontFaces(page)).filter((face) => face.family === "Montserrat");
  expect(faces.length).toBeGreaterThan(0);
  expect(faces.every((face) => face.display === "swap")).toBe(true);
  // Glyphs are on screen, from a font of the device.
  await expect(async () => {
    const fonts = await paintedFonts(page, "h1");
    expect(fonts.some((font) => !font.isCustomFont && font.glyphCount > 0)).toBe(true);
  }).toPass();

  release();
  await expect(async () => {
    const fonts = await paintedFonts(page, "h1");
    expect(fonts.every((font) => font.isCustomFont)).toBe(true);
  }).toPass();
});
