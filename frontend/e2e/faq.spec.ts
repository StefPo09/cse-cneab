import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const entry = {
  display_order: 0,
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const faqs = [
  { ...entry, id: 1, category: "events", question: "Unde văd activitățile?", answer: "Pe pagina de evenimente." },
  { ...entry, id: 2, category: "about", question: "Ce este consiliul?", answer: "Îi reprezintă pe elevii școlii." },
  { ...entry, id: 3, category: "feedback", question: "Cum trimit o propunere?", answer: "Folosește formularul.\nPrima pagină are Cutia cu idei." },
];

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

async function openFaq(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(
      json(new URL(route.request().url()).pathname.endsWith("/faq") ? faqs : []),
    ),
  );
  await page.goto("/intrebari-frecvente");
  await expect(page.getByRole("button", { name: "Ce este consiliul?" })).toBeVisible();
}

test("faq: questions are grouped under headings in a fixed order", async ({ page }) => {
  await openFaq(page);

  await expect(page).toHaveTitle("Întrebări frecvente | Consiliul Școlar al Elevilor CNEAB");
  await expect(page.locator("main h2")).toHaveText([
    "Despre CȘE și reprezentare",
    "Evenimente și participare",
    "Idei, feedback și sesizări",
    "Nu ai găsit răspunsul?",
  ]);
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(3);
  await expect(page.getByRole("link", { name: "Scrie-ne" })).toHaveAttribute("href", "/#trimite-idee");
});

test("faq: an answer opens and closes from the keyboard", async ({ page }) => {
  await openFaq(page);
  const question = page.getByRole("button", { name: "Ce este consiliul?" });
  const answer = page.getByText("Îi reprezintă pe elevii școlii.");

  await expect(question).toHaveAttribute("aria-expanded", "false");
  await expect(answer).toBeHidden();

  await question.focus();
  await page.keyboard.press("Enter");
  await expect(question).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("region", { name: "Ce este consiliul?" })).toContainText(
    "Actualizat la 1 ianuarie 2026",
  );
  await expect(answer).toBeVisible();

  await page.keyboard.press("Space");
  await expect(question).toHaveAttribute("aria-expanded", "false");
  await expect(answer).toBeHidden();
});

test("faq: search matches questions and answers without diacritics", async ({ page }) => {
  await openFaq(page);
  const search = page.getByRole("searchbox", { name: "Caută în întrebări și răspunsuri" });
  const headings = page.getByRole("heading", { level: 3 });

  await search.fill("activitatile");
  await expect(headings).toHaveText([/Unde văd activitățile\?/]);

  await search.fill("CUTIA CU IDEI");
  await expect(headings).toHaveText([/Cum trimit o propunere\?/]);

  await search.fill("nimic asemanator");
  await expect(headings).toHaveCount(0);
  await expect(page.getByText("Nu am găsit nicio întrebare potrivită.")).toBeVisible();

  await page.getByRole("button", { name: "Șterge căutarea" }).click();
  await expect(search).toHaveValue("");
  await expect(headings).toHaveCount(3);
});

test("faq: the category filter combines with search and is cleared with it", async ({ page }) => {
  await openFaq(page);
  const filter = page.getByRole("group", { name: "Filtrează întrebările după categorie" });
  const headings = page.getByRole("heading", { level: 3 });

  // Only categories that have questions are offered.
  await expect(filter.getByRole("button")).toHaveCount(4);
  await filter.getByRole("button", { name: "Evenimente și participare" }).click();
  await expect(headings).toHaveCount(1);

  await page.getByRole("searchbox").fill("formular");
  await expect(headings).toHaveCount(0);
  await page.getByRole("button", { name: "Șterge căutarea" }).click();
  await expect(headings).toHaveCount(3);
  await expect(filter.getByRole("button", { name: "Toate" })).toHaveAttribute("aria-pressed", "true");
});

test("faq: the page fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openFaq(page);
  await page.getByRole("button", { name: "Cum trimit o propunere?" }).click();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("faq: the homepage links to it from the menus and its own section", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill(json([])));
  await page.route("**/_next/image**", (route) => route.abort());
  await page.goto("/");

  for (const name of ["Navigare principală", "Navigare mobilă", "Navigare subsol"]) {
    await expect(
      page.locator(`nav[aria-label="${name}"] a[href="/intrebari-frecvente"]`),
    ).toHaveCount(1);
  }
  await page.getByRole("link", { name: "Vezi toate întrebările" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Întrebări frecvente" })).toBeVisible();
});

test("faq: the homepage shows the first five questions, each opening in place", async ({ page }) => {
  const many = Array.from({ length: 7 }, (_, index) => ({
    ...faqs[0], id: index + 1, question: `Întrebarea ${index + 1}?`, answer: `Răspunsul ${index + 1}.`,
  }));
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(json(new URL(route.request().url()).pathname.endsWith("/faq") ? many : [])),
  );
  await page.route("**/_next/image**", (route) => route.abort());
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const section = page.getByRole("region", { name: "Întrebări frecvente" });

  await expect(section.getByRole("heading", { level: 3 })).toHaveText(
    [1, 2, 3, 4, 5].map((number) => new RegExp(`Întrebarea ${number}\\?`)),
  );
  await expect(section.getByText("Răspunsul 2.")).toBeHidden();
  await section.getByRole("button", { name: "Întrebarea 2?" }).click();
  await expect(section.getByText("Răspunsul 2.")).toBeVisible();
  await expect(section.getByRole("link", { name: "Vezi toate întrebările" })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("faq: the homepage offers a retry when the questions fail to load", async ({ page }) => {
  let failing = true;
  await page.route("**/api/v1/**", (route) => {
    const asked = new URL(route.request().url()).pathname.endsWith("/faq");
    return route.fulfill(asked && failing ? json({}, 503) : json(asked ? faqs : []));
  });
  await page.route("**/_next/image**", (route) => route.abort());
  await page.goto("/");
  const section = page.getByRole("region", { name: "Întrebări frecvente" });

  await expect(section.getByText("Întrebările nu au putut fi încărcate")).toBeVisible();
  failing = false;
  await section.getByRole("button", { name: /Încearcă din nou/ }).click();
  await expect(section.getByRole("button", { name: "Ce este consiliul?" })).toBeVisible();
});

type Sent = { method: string; path: string; body: unknown };

async function openAdmin(page: Page, role: string) {
  const sent: Sent[] = [];
  const stored = [{ ...faqs[1], status: "draft" }];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (request.method() !== "GET") {
      const body: unknown = request.method() === "DELETE" ? null : request.postDataJSON();
      sent.push({ method: request.method(), path, body });
      if (request.method() === "DELETE") {
        stored.splice(0, 1);
        return route.fulfill({ status: 204 });
      }
      if (request.method() === "PATCH") Object.assign(stored[0], body);
      else stored.push({ ...faqs[0], ...(body as object), id: 9 });
      return route.fulfill(json(stored.at(-1)));
    }
    if (path === "/auth/me") {
      return route.fulfill(
        json({ username: "ci", display_name: "Membru CI", role, member_id: null }),
      );
    }
    return route.fulfill(json(path === "/faq" ? stored : []));
  });
  await page.goto("/admin#intrebari");
  return sent;
}

test("faq: the administrator adds, publishes and deletes a question", async ({ page }) => {
  const revalidated: unknown[] = [];
  await page.route("**/revalidare", (route) => {
    revalidated.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  const sent = await openAdmin(page, "admin");
  const section = page.locator("#intrebari");
  const form = section.getByRole("form", { name: "Întrebare nouă" });

  await form.getByLabel("Întrebare", { exact: true }).fill("  Cine poate participa? ");
  await form.getByLabel("Răspuns").fill("Orice elev.");
  await form.getByLabel("Categorie").selectOption("events");
  await form.getByLabel(/^Ordine/).fill("3");
  await form.getByRole("button", { name: "Adaugă întrebarea" }).click();
  await expect(section.getByRole("status")).toHaveText("Întrebarea a fost adăugată.");
  expect(sent[0]).toEqual({
    method: "POST",
    path: "/faq",
    body: {
      question: "Cine poate participa?",
      answer: "Orice elev.",
      category: "events",
      display_order: 3,
      status: "draft",
    },
  });

  const card = section.locator("details").filter({ hasText: "Ce este consiliul?" });
  await card.locator("summary").click();
  await card.getByLabel("Stare").selectOption("published");
  await card.getByRole("button", { name: "Salvează întrebarea" }).click();
  await expect(section.getByRole("status")).toHaveText("Întrebarea a fost actualizată.");
  expect(sent[1]).toMatchObject({ method: "PATCH", path: "/faq/2", body: { status: "published" } });

  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Șterge întrebarea" }).click();
  await expect(section.getByRole("status")).toHaveText("Întrebarea a fost ștearsă.");
  expect(sent[2]).toMatchObject({ method: "DELETE", path: "/faq/2" });
  // Each accepted change expires the server's copy of the public page.
  await expect.poll(() => revalidated).toEqual([{ tag: "faq" }, { tag: "faq" }, { tag: "faq" }]);
});

test("faq: the president adds a question but cannot change or delete one", async ({ page }) => {
  await page.route("**/revalidare", (route) => route.fulfill({ status: 204 }));
  const sent = await openAdmin(page, "president");
  const section = page.locator("#intrebari");
  const form = section.getByRole("form", { name: "Întrebare nouă" });

  await form.getByLabel("Întrebare", { exact: true }).fill("Cine poate participa?");
  await form.getByLabel("Răspuns").fill("Orice elev.");
  await form.getByLabel("Stare").selectOption("published");
  await form.getByRole("button", { name: "Adaugă întrebarea" }).click();
  await expect(section.getByRole("status")).toHaveText("Întrebarea a fost adăugată.");
  expect(sent).toMatchObject([{ method: "POST", path: "/faq", body: { status: "published" } }]);

  const card = section.locator("details").filter({ hasText: "Ce este consiliul?" });
  await card.locator("summary").click();
  await expect(card.getByText(faqs[1].answer)).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(card.getByRole("textbox")).toHaveCount(0);
});

test("faq: other staff roles have no FAQ administration", async ({ page }) => {
  await openAdmin(page, "secretary");

  await expect(page.locator("#notificari")).toBeVisible();
  await expect(page.locator("aside nav").getByRole("link", { name: "Întrebări frecvente" })).toHaveCount(0);
  await expect(page.locator("#intrebari")).toHaveCount(0);
});

test("faq: a search result opens its answer", async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    ...faqs[1],
    id: index + 1,
    display_order: index,
    question: `Întrebarea numărul ${index + 1}?`,
  }));
  const found = {
    query: "numarul",
    groups: [
      {
        type: "faq",
        total: 1,
        items: [
          {
            id: 12,
            title: "Întrebarea numărul 12?",
            excerpt: "",
            href: "/intrebari-frecvente#faq-12",
            category: null,
            date: null,
          },
        ],
      },
    ],
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill(json(path.endsWith("/search") ? found : path.endsWith("/faq") ? many : []));
  });
  await page.goto("/cautare?q=numarul");
  await expect(page.getByRole("heading", { level: 2, name: "Întrebări frecvente" })).toBeVisible();

  await page.getByRole("link", { name: /Întrebarea numărul 12/ }).click();

  await expect(page).toHaveURL(/\/intrebari-frecvente#faq-12$/);
  const question = page.getByRole("button", { name: "Întrebarea numărul 12?" });
  await expect(question).toHaveAttribute("aria-expanded", "true");
  await expect(question).toBeFocused();
  await expect(question).toBeInViewport();
});
