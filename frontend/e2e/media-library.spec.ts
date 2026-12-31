import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";

import { feedPage } from "./feed";

const gif = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");
const imageUrl = `/api/v1/media/files/${"a".repeat(32)}.webp`;
const documentUrl = `/api/v1/media/files/${"b".repeat(32)}.pdf`;

const image = {
  id: 1,
  url: imageUrl,
  kind: "image",
  original_name: "balul.jpg",
  content_type: "image/webp",
  size_bytes: 204800,
  width: 1200,
  height: 800,
  widths: [480, 960],
  alt_text: "Elevi la balul bobocilor",
  is_decorative: false,
  created_at: "2026-01-01T00:00:00Z",
  deleted_at: null as string | null,
  used_by: [] as { type: string; id: number; title: string; published: boolean }[],
  can_manage: true,
};

const usedImage = {
  ...image,
  id: 2,
  original_name: "echipa.jpg",
  used_by: [{ type: "team_member", id: 1, title: "Membru de test", published: true }],
};

const uploadedDocument = {
  ...image,
  id: 3,
  url: documentUrl,
  kind: "document",
  original_name: "regulament.pdf",
  content_type: "application/pdf",
  width: null,
  height: null,
  widths: [],
  alt_text: null,
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** A signed-in panel with a stubbed API; returns the requests that change data. */
async function stubPanel(page: Page, role = "admin") {
  const changes: Request[] = [];
  let assets = [image, usedImage];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    if (path.startsWith("/media/files/")) {
      return route.fulfill({ status: 200, contentType: "image/gif", body: gif });
    }
    if (request.method() !== "GET") changes.push(request);
    if (path === "/auth/me") {
      return route.fulfill(
        json({ username: "ci", display_name: "Membru CI", role, member_id: null }),
      );
    }
    if (path === "/media" && request.method() === "GET") {
      const deleted = url.searchParams.get("deleted") === "true";
      const kind = url.searchParams.get("kind");
      const source = kind === "document" ? [uploadedDocument] : assets;
      return route.fulfill(json(source.filter((a) => (a.deleted_at !== null) === deleted)));
    }
    if (path === "/media") {
      const kind = url.searchParams.get("kind");
      return route.fulfill(json(kind === "document" ? uploadedDocument : { ...image, id: 9 }, 201));
    }
    if (path.startsWith("/media/") && request.method() === "DELETE") {
      assets = assets.map((a) =>
        path === `/media/${a.id}` ? { ...a, deleted_at: "2026-01-02T00:00:00Z" } : a,
      );
      return route.fulfill({ status: 204 });
    }
    if (request.method() !== "GET") return route.fulfill(json({ id: 1 }, 201));
    return route.fulfill(json([]));
  });
  return changes;
}

const png = { name: "poză nouă.png", mimeType: "image/png", buffer: gif };

test("media: the library uploads an image only with alternative text", async ({ page }) => {
  const changes = await stubPanel(page);
  await page.goto("/admin#media");
  const library = page.locator("#media");
  await expect(library.getByRole("heading", { name: "balul.jpg" })).toBeVisible();

  await library.getByLabel("Imagine de încărcat").setInputFiles(png);
  await library.getByRole("button", { name: "Încarcă fișierul" }).click();
  await expect(library.getByRole("alert")).toContainText("text alternativ");
  expect(changes).toHaveLength(0);

  await library.getByLabel("Text alternativ", { exact: true }).fill("Sală plină");
  await library.getByRole("button", { name: "Încarcă fișierul" }).click();
  await expect(page.getByRole("status").filter({ hasText: "încărcat" })).toBeVisible();
  const headers = changes[0].headers();
  expect(decodeURIComponent(headers["x-file-name"])).toBe("poză nouă.png");
  expect(decodeURIComponent(headers["x-alt-text"])).toBe("Sală plină");
  expect(headers["content-type"]).toBe("application/octet-stream");
});

test("media: the file picker looks like a button and opens the file dialog", async ({ page }) => {
  await stubPanel(page);
  await page.goto("/admin#media");
  const input = page.locator("#media").getByLabel("Imagine de încărcat");
  const border = await input.evaluate(
    (element) => getComputedStyle(element, "::file-selector-button").borderTopWidth,
  );
  expect(border).toBe("1px");

  const chooser = page.waitForEvent("filechooser");
  await input.click({ position: { x: 20, y: 10 } });
  await (await chooser).setFiles(png);
  await expect(input).toHaveValue(/poză nouă\.png$/);
});

test("media: a used file cannot be deleted and an unused one goes to the trash", async ({ page }) => {
  await stubPanel(page);
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/admin#media");

  const used = page.getByRole("article", { name: "echipa.jpg" });
  await expect(used).toContainText("Folosit în: profil „Membru de test”");
  await expect(used.getByRole("button", { name: "Șterge" })).toBeDisabled();

  await page.getByRole("article", { name: "balul.jpg" }).getByRole("button", { name: "Șterge" }).click();
  await expect(page.getByRole("article", { name: "balul.jpg" })).toHaveCount(0);
  await page.getByLabel("Arată coșul").check();
  await expect(
    page.getByRole("article", { name: "balul.jpg" }).getByRole("button", { name: "Restaurează" }),
  ).toBeVisible();
});

test("media: an article takes its cover from the library", async ({ page }) => {
  const changes = await stubPanel(page);
  await page.goto("/admin#continut");
  const form = page.locator("#continut form").first();
  await form.getByLabel("Titlu").fill("Articol cu imagine");
  await form.getByLabel("Conținut", { exact: true }).fill("Text.");
  await form.getByRole("button", { name: "Încarcă sau alege din bibliotecă" }).click();
  await form.getByRole("button", { name: "Alege balul.jpg" }).click();
  await expect(form.getByLabel("Link imagine (opțional)")).toHaveValue(imageUrl);
  await form.getByRole("button", { name: "Salvează conținutul" }).click();

  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0].postDataJSON().cover_image_url).toBe(imageUrl);
  // A saved form is emptied, the chosen file included.
  await expect(form.getByLabel("Link imagine (opțional)")).toHaveValue("");
});

test("media: an uploaded document keeps its original name", async ({ page }) => {
  const changes = await stubPanel(page);
  await page.goto("/admin#continut");
  const form = page.locator("#continut form").filter({ hasText: "Adaugă document" });
  await form.getByLabel("Titlu").fill("Regulament");
  await form.getByLabel("Categorie").fill("Reguli");
  await form.getByRole("button", { name: "Încarcă sau alege din bibliotecă" }).click();
  await form.getByLabel("Document de încărcat").setInputFiles({
    name: "regulament.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\n%%EOF"),
  });
  await form.getByRole("button", { name: "Încarcă fișierul" }).click();
  await expect(form.getByLabel("Link fișier")).toHaveValue(documentUrl);
  await form.getByRole("button", { name: "Adaugă document" }).click();

  await expect.poll(() => changes.length).toBe(2);
  expect(changes[1].postDataJSON()).toMatchObject({
    file_url: documentUrl,
    file_name: "regulament.pdf",
  });
});

test("media: events accept a cover link and the president sees no document upload", async ({ page }) => {
  const changes = await stubPanel(page, "president");
  await page.goto("/admin#evenimente");
  const form = page.locator("#evenimente form").first();
  await form.getByLabel("Titlul evenimentului").fill("Târg");
  await form.getByLabel("Începe la").fill("2035-05-10T10:00");
  await form.getByLabel("Descriere", { exact: true }).fill("Detalii.");
  await form.getByLabel("Link imagine (opțional)").fill("https://cneab.ro/poza.jpg");
  await form.getByRole("button", { name: "Adaugă eveniment" }).click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0].postDataJSON().cover_image_url).toBe("https://cneab.ro/poza.jpg");

  await page.locator("aside nav").getByRole("link", { name: "Bibliotecă media" }).click();
  await expect(page.locator("#media").getByLabel("Imagine de încărcat")).toBeVisible();
  await expect(page.locator("#media").getByLabel("Tip de fișier")).toHaveCount(0);
});

const post = {
  id: 1,
  slug: "articol",
  title: "Articol cu imagine",
  excerpt: null,
  content: "Text.",
  post_type: "news",
  status: "published",
  published_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  cover_image_url: imageUrl,
  cover_image_media: {
    alt: "Elevi la balul bobocilor",
    decorative: 0,
    width: 1200,
    height: 800,
    widths: [480, 960],
  },
};

/** Answers the public feeds; `items` is keyed by section. */
async function stubPublic(page: Page, items: Record<string, unknown[]>) {
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1/", "");
    if (path.startsWith("media/files/")) {
      return route.fulfill({ status: 200, contentType: "image/gif", body: gif });
    }
    const section = path.replace("/feed", "");
    return route.fulfill(json(path.endsWith("/feed") ? feedPage(items[section]) : []));
  });
}

test("media: public cards use the generated sizes and the stored description", async ({ page }) => {
  await stubPublic(page, { posts: [post] });
  await page.goto("/noutati");

  const picture = page.getByRole("img", { name: "Elevi la balul bobocilor" });
  await expect(picture).toBeVisible();
  const sources = await picture.getAttribute("srcset");
  expect(sources).toContain(imageUrl.replace(".webp", "-480.webp"));
  expect(sources).toContain(imageUrl.replace(".webp", "-960.webp"));
});

test("media: a decorative picture has an empty description", async ({ page }) => {
  const media = { ...post.cover_image_media, alt: null, decorative: 1 };
  await stubPublic(page, { posts: [{ ...post, cover_image_media: media }] });
  await page.goto("/noutati");

  await expect(page.locator(`article img[src*="${"a".repeat(32)}"]`)).toHaveAttribute("alt", "");
});

test("media: an uploaded public document can be opened and previewed", async ({ page }) => {
  await stubPublic(page, {
    documents: [
      {
        id: 1,
        title: "Regulament încărcat",
        description: null,
        category: "Reguli",
        file_url: documentUrl,
        file_name: "regulament.pdf",
        is_public: true,
        published_at: "2026-01-01T00:00:00Z",
      },
    ],
  });
  await page.goto("/documente");

  await expect(page.getByRole("link", { name: /Deschide documentul/ })).toHaveAttribute("href", documentUrl);
  await page.getByRole("button", { name: "Previzualizează" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", documentUrl);
});

test("media: text written for one article wins over the upload's own", async ({ page }) => {
  await stubPublic(page, { posts: [{ ...post, cover_image_alt: "Scena în timpul balului" }] });
  await page.goto("/noutati");

  await expect(page.getByRole("img", { name: "Scena în timpul balului" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Elevi la balul bobocilor" })).toHaveCount(0);
});

test("media: changing alternative text expires the cached public pages", async ({ page }) => {
  await stubPanel(page);
  const expired: string[] = [];
  await page.route("**/revalidare", (route) => {
    expired.push(route.request().postDataJSON().tag);
    return route.fulfill({ status: 204 });
  });
  await page.goto("/admin#media");
  const item = page.getByRole("article", { name: "balul.jpg" });
  await item.getByText("Editează textul alternativ").click();
  await item.getByLabel("Text alternativ nou").fill("Dans în sala festivă");
  await item.getByRole("button", { name: "Salvează" }).click();

  await expect.poll(() => [...expired].sort()).toEqual(["events", "posts", "team-members"]);
});
