import { expect, test } from "@playwright/test";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { hasLocalMatch } from "next/dist/shared/lib/match-local-pattern";
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern";

import {
  isOptimizableImage,
  localImagePatterns,
  remoteImagePatterns,
} from "../src/lib/image-sources";
import { feedPage } from "./feed";

const UPLOADS = "https://cneab.ro/wp/wp-content/uploads";
const approved = `${UPLOADS}/2026/coperta.jpg`;
const elsewhere = "https://example.com/coperta.jpg";

const gif = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");

const post = (id: number, cover: string) => ({
  id,
  slug: `articol-${id}`,
  title: `Articol ${id}`,
  summary: "Rezumat de test.",
  content: "Conținut de test.",
  cover_image_url: cover,
  post_type: "news",
  published_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
});

const member = (id: number, photo: string) => ({
  id,
  name: `Membru ${id}`,
  position: "Voluntar",
  bio: null,
  responsibilities: null,
  projects: null,
  achievements: null,
  contact_email: null,
  contact_url: null,
  photo_url: photo,
  display_order: id,
  is_active: true,
  updated_at: "2026-01-01T00:00:00Z",
});

/** No backend and no third-party network: both are answered here. */
async function stub(page: Page, api: Record<string, unknown>) {
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1/", "");
    return route.fulfill({
      status: path in api ? 200 : 404,
      contentType: "application/json",
      body: JSON.stringify(api[path] ?? {}),
    });
  });
  const image = { status: 200, contentType: "image/gif", body: gif };
  await page.route("**/_next/image**", (route) => route.fulfill(image));
  await page.route("https://example.com/**", (route) => route.fulfill(image));
}

const optimized = (url: string) => new RegExp(`^/_next/image\\?url=${encodeURIComponent(url)}&`);

const optimize = (request: APIRequestContext, url: string, accept: string, extra = "w=128&q=75") =>
  request.get(`/_next/image?url=${encodeURIComponent(url)}&${extra}`, {
    headers: { Accept: accept },
  });

/** The width the browser asked the optimizer for. */
const requestedWidth = (image: Locator) =>
  image.evaluate((element: HTMLImageElement) =>
    Number(new URL(element.currentSrc).searchParams.get("w")),
  );

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("images: the allowlist agrees with the Next.js matcher", () => {
  const nextAllows = (src: string) =>
    src.startsWith("/")
      ? !src.startsWith("//") && hasLocalMatch(localImagePatterns, src)
      : hasRemoteMatch([], remoteImagePatterns, new URL(src));

  for (const src of [approved, `${UPLOADS}/a%20b.png`, "/cse-cneab-logo.png"]) {
    expect(isOptimizableImage(src), src).toBe(true);
    expect(nextAllows(src), src).toBe(true);
  }
  for (const src of [
    elsewhere,
    "http://cneab.ro/wp/wp-content/uploads/a.jpg",
    "https://cneab.ro.example.com/wp/wp-content/uploads/a.jpg",
    "https://sub.cneab.ro/wp/wp-content/uploads/a.jpg",
    "https://cneab.ro:8443/wp/wp-content/uploads/a.jpg",
    `${UPLOADS}/a.jpg?v=2`,
    `${UPLOADS}/../../secret.jpg`,
    "https://cneab.ro/wp/a.jpg",
    "//cneab.ro/wp/wp-content/uploads/a.jpg",
    "/api/v1/posts",
    "/folder/a.png",
    "/a.png?v=2",
  ]) {
    expect(isOptimizableImage(src), src).toBe(false);
    expect(nextAllows(src), src).toBe(false);
  }
  // Allowed by the patterns, but the optimizer itself refuses SVG.
  expect(isOptimizableImage(`${UPLOADS}/a.svg`)).toBe(false);
  expect(isOptimizableImage("not a url")).toBe(false);
});

test("images: the optimizer serves the best format the browser accepts", async ({ request }) => {
  const source = await request.get("/cse-cneab-logo.png");
  const sourceSize = (await source.body()).length;

  for (const [accept, type] of [
    ["image/avif,image/webp,*/*", "image/avif"],
    ["image/webp,*/*", "image/webp"],
    ["image/png", "image/png"],
  ]) {
    const response = await optimize(request, "/cse-cneab-logo.png", accept);
    expect(response.status(), accept).toBe(200);
    expect(response.headers()["content-type"]).toBe(type);
    expect((await response.body()).length).toBeLessThan(sourceSize / 2);
  }
});

test("images: the optimizer rejects anything outside the allowlist", async ({ request }) => {
  for (const url of [
    elsewhere,
    "http://cneab.ro/wp/wp-content/uploads/a.jpg",
    "https://cneab.ro/wp/a.jpg",
    `${UPLOADS}/a.jpg?v=2`,
    "http://127.0.0.1:8000/a.png",
    "/api/v1/posts",
    "/file.svg",
  ]) {
    expect((await optimize(request, url, "image/webp")).status(), url).toBe(400);
  }
  for (const extra of ["w=3840&q=75", "w=128&q=100"]) {
    const response = await optimize(request, "/cse-cneab-logo.png", "image/webp", extra);
    expect(response.status(), extra).toBe(400);
  }
});

test("images: only approved covers go through the optimizer", async ({ page }) => {
  await stub(page, { "posts/feed": feedPage([post(1, approved), post(2, elsewhere)]) });
  await page.goto("/noutati");

  const first = page.getByRole("img", { name: "Imagine pentru articolul Articol 1" });
  await expect(first).toHaveAttribute("src", optimized(approved));
  await expect(first).toHaveAttribute("srcset", /w=640.* 640w/);
  await expect(first).toHaveAttribute("loading", "eager");

  const second = page.getByRole("img", { name: "Imagine pentru articolul Articol 2" });
  await expect(second).toHaveAttribute("src", elsewhere);
  await expect(second).not.toHaveAttribute("srcset");
  await expect(second).toHaveAttribute("loading", "lazy");
});

test("images: a document preview from another host loads directly", async ({ page }) => {
  const file = "https://example.com/afis.png";
  await stub(page, {
    "documents/feed": {
      ...feedPage([{
        id: 1,
        title: "Afiș",
        description: null,
        category: "Afișe",
        file_url: file,
        file_name: "afis.png",
        is_public: true,
        published_at: "2026-01-01T00:00:00Z",
      }]),
      categories: ["Afișe"],
    },
  });
  await page.goto("/documente");
  await page.getByRole("button", { name: "Previzualizează" }).click();

  await expect(page.getByRole("img", { name: "Previzualizare: Afiș" })).toHaveAttribute("src", file);
});

test("images: portraits and covers request the size they are shown at", async ({ page }) => {
  const members = [1, 2, 3, 4, 5].map((id) => member(id, `${UPLOADS}/m${id}.jpg`));
  await stub(page, {
    "team-members": members,
    "posts/feed": feedPage([1, 2, 3].map((id) => post(id, approved))),
  });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/echipa");
  const portrait = page.getByRole("img", { name: "Fotografie portret: Membru 1" });
  await portrait.scrollIntoViewIfNeeded();
  await expect(portrait).toHaveJSProperty("complete", true);
  // Five columns of about 230px: the next width up is 256.
  expect(await requestedWidth(portrait)).toBe(256);

  await page.goto("/noutati");
  const cover = page.getByRole("img", { name: "Imagine pentru articolul Articol 1" });
  await expect(cover).toHaveJSProperty("complete", true);
  // Three columns of about 400px: the next width up is 640.
  expect(await requestedWidth(cover)).toBe(640);
});

test("images: the team header shows every head below the text, over the group photo", async ({ page }) => {
  await stub(page, { "team-members": [] });

  for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 800 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/echipa");
    const photo = page.getByRole("img", { name: "Fotografie de grup cu membrii Biroului executiv" });
    await expect(photo).toHaveAttribute("fetchpriority", "high");
    // Rejects if the optimizer refuses the file.
    await photo.evaluate((element: HTMLImageElement) => element.decode());

    // The photo is behind the logo, shown whole in width, with every head below
    // the text and the logo: the tallest hair starts 27.9% of the width down.
    // Measured in one step, so scrolling cannot move one box against another.
    const layout = await page.locator("section.brand-hero").evaluate((hero) => {
      const box = (selector: string) => hero.querySelector(selector)!.getBoundingClientRect();
      const photo = box('img[alt^="Fotografie de grup"]');
      const logo = box('img[alt^="Sigla"]');
      return {
        width: photo.width,
        photoTop: photo.top,
        heads: photo.top + 0.279 * photo.width,
        logoBottom: logo.bottom,
        textBottom: box("p:last-of-type").bottom,
      };
    });
    expect(layout.width).toBe(viewport.width);
    expect(layout.heads).toBeGreaterThan(layout.logoBottom);
    expect(layout.heads).toBeGreaterThan(layout.textBottom);
    expect(layout.photoTop).toBeLessThan(layout.logoBottom);
    expect(await noHorizontalOverflow(page)).toBe(true);
  }
});

test("images: loading moves nothing and fits a phone screen", async ({ page }) => {
  await stub(page, { "posts/feed": feedPage([post(1, approved), post(2, elsewhere)]) });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  for (const pattern of ["**/_next/image**", "https://example.com/**"]) {
    await page.route(pattern, async (route) => {
      await held;
      await route.fulfill({ status: 200, contentType: "image/gif", body: gif });
    });
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/noutati", { waitUntil: "domcontentloaded" });

  const headings = page.getByRole("heading", { name: /^Articol \d$/ });
  await expect(headings).toHaveCount(2);
  const positions = () =>
    headings.evaluateAll((elements) =>
      elements.map((element) => (element as HTMLElement).offsetTop),
    );
  const before = await positions();

  release();
  for (const name of ["Articol 1", "Articol 2"]) {
    const image = page.getByRole("img", { name: `Imagine pentru articolul ${name}` });
    await image.scrollIntoViewIfNeeded();
    // Waits for the image, and rejects if it is broken.
    await image.evaluate((element: HTMLImageElement) => element.decode());
  }
  expect(await positions()).toEqual(before);
  expect(await noHorizontalOverflow(page)).toBe(true);
});

test("images: the main image above the fold is not lazy-loaded", async ({ page }) => {
  await stub(page, { "team-members/1": member(1, approved), "team-members": [] });

  await page.goto("/");
  const hero = page.locator('img[src*="sediul-principal"]');
  await expect(hero).not.toHaveAttribute("loading", "lazy");
  await expect(hero).toHaveAttribute("fetchpriority", "high");

  await page.goto("/echipa/1");
  const portrait = page.getByRole("img", { name: "Fotografie portret: Membru 1" });
  await expect(portrait).toHaveAttribute("loading", "eager");
  await expect(portrait).toHaveAttribute("fetchpriority", "high");
});
