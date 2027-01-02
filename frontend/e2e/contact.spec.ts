import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const member = (id: number, name: string, position: string, contact_email: string | null) => ({
  id,
  name,
  position,
  bio: null,
  responsibilities: null,
  projects: null,
  achievements: null,
  contact_email,
  contact_url: null,
  photo_url: null,
  display_order: id,
  is_active: true,
});

const team = (email: string | null) => [
  member(1, "Vice Exemplu", "Vicepreședinte", "vice@example.com"),
  member(2, "Președinte Exemplu", "Președinte", email),
];

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** Answers each request with the shape the API has; the homepage asks for several. */
async function stubApi(page: Page, email: string | null = "presedinte@example.com") {
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/team-members")) return route.fulfill(json(team(email)));
    if (path.endsWith("/feed")) return route.fulfill(json({ items: [], next_cursor: null }));
    if (path.endsWith("/auth/me")) return route.fulfill(json({ detail: "Neautentificat" }, 401));
    return route.fulfill(json([]));
  });
  await page.route("**/_next/image**", (route) => route.abort());
}

async function fill(page: Page) {
  await page.getByLabel("Nume", { exact: true }).fill("Elev Curios");
  await page.getByLabel("Email").fill("curios@example.com");
  await page.getByLabel("Subiect").fill("Voluntariat");
  await page.getByLabel("Mesaj").fill("Cum mă pot înscrie?");
}

test("contact page shows the identification data and the president", async ({ page }) => {
  await stubApi(page);
  await page.goto("/contact");

  await expect(page).toHaveTitle("Contact | Consiliul Școlar al Elevilor CNEAB");
  const data = page.getByRole("region", { name: "Date de identificare" });
  await expect(data).toContainText("Președinte Exemplu (Președinte)");
  await expect(data).not.toContainText("Vice Exemplu");
  await expect(data).toContainText("Brașov, str. Lungă 198, jud. Brașov, 500059, Parter, Sala A2");
  await expect(data.getByRole("link", { name: "contact@csecneab.ro" })).toHaveAttribute(
    "href",
    "mailto:contact@csecneab.ro",
  );
  // The council's address, never the president's own.
  await expect(data).not.toContainText("presedinte@example.com");
  await expect(
    data.getByRole("link", { name: "https://cse-cneab.adv.ro/", exact: true }),
  ).toHaveAttribute("href", "https://cse-cneab.adv.ro/");
  await expect(data.getByRole("link", { name: "+40 742 583 105" })).toHaveAttribute(
    "href",
    "tel:+40742583105",
  );
});

test("contact page keeps the council's address without a president", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill(json([])));
  await page.goto("/contact");

  const data = page.getByRole("region", { name: "Date de identificare" });
  await expect(data.getByRole("link", { name: "contact@csecneab.ro" })).toBeVisible();
  await expect(data.getByRole("term").filter({ hasText: "Reprezentant" })).toHaveCount(0);
});

test("contact form sends every field and thanks the sender", async ({ page }) => {
  await stubApi(page);
  let body: unknown;
  await page.route("**/api/v1/contact", (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 202 });
  });
  await page.goto("/contact");
  await fill(page);
  await page.getByRole("button", { name: "Trimite" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Mulțumim" })).toBeVisible();
  await expect(page.getByLabel("Mesaj")).toHaveValue("");
  expect(body).toEqual({
    name: "Elev Curios",
    email: "curios@example.com",
    subject: "Voluntariat",
    message: "Cum mă pot înscrie?",
  });
});

test("contact form keeps the text and says when the limit is reached", async ({ page }) => {
  await stubApi(page);
  const detail = "Ai atins limita de 5 mesaje pe zi. Poți trimite din nou mâine.";
  await page.route("**/api/v1/contact", (route) => route.fulfill(json({ detail }, 429)));
  await page.goto("/contact");
  await fill(page);
  await page.getByRole("button", { name: "Trimite" }).click();

  await expect(page.getByRole("status").filter({ hasText: detail })).toBeVisible();
  await expect(page.getByLabel("Mesaj")).toHaveValue("Cum mă pot înscrie?");
});

test("contact form does not send fields made of spaces", async ({ page }) => {
  await stubApi(page);
  let requests = 0;
  await page.route("**/api/v1/contact", (route) => {
    requests += 1;
    return route.fulfill({ status: 202 });
  });
  await page.goto("/contact");
  await fill(page);
  await page.getByLabel("Subiect").fill("   ");
  await page.getByRole("button", { name: "Trimite" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Completează" })).toBeVisible();
  expect(requests).toBe(0);
});

test("contact links on the homepage lead to the contact page, which fits a phone", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await stubApi(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  // Every section has its data by now, so a crash while showing it is caught.
  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);

  await expect(
    page.getByRole("navigation", { name: "Navigare subsol" }).getByRole("link", { name: "Contact" }),
  ).toHaveAttribute("href", "/contact");
  const mobile = page.locator('nav[aria-label="Navigare mobilă"]');
  await page.locator("details").filter({ has: mobile }).locator("summary").click();
  await mobile.getByRole("link", { name: "Contact" }).click();
  await expect(page).toHaveURL("/contact");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Contact");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

test("administrator chooses which vice-president hears about contact messages", async ({
  page,
}) => {
  const account = (id: number, username: string, role: string, receives_contact: boolean) => ({
    id,
    code: `user_${id}`,
    username,
    first_name: username,
    last_name: "",
    email: null,
    role,
    member_id: null,
    is_active: true,
    must_change_password: false,
    receives_contact,
  });
  const accounts = [
    account(1, "admin", "admin", false),
    account(2, "vice", "vice_president", false),
  ];
  let sent: unknown;
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me") {
      return route.fulfill(
        json({ username: "admin", display_name: "Admin", role: "admin", member_id: null }),
      );
    }
    if (path === "/users/2") {
      sent = route.request().postDataJSON();
      accounts[1] = { ...accounts[1], receives_contact: true };
      return route.fulfill(json(accounts[1]));
    }
    return route.fulfill(json(path === "/users" ? accounts : []));
  });
  await page.goto("/admin#conturi");

  const checkbox = page.getByLabel("Primește notificări pentru mesajele de contact");
  await expect(checkbox).toHaveCount(1);
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  expect(sent).toEqual({ receives_contact: true });
});

test("every public footer links to Instagram and TikTok", async ({ page }) => {
  await stubApi(page);

  for (const path of ["/", "/contact", "/implica-te", "/documente", "/confidentialitate"]) {
    await page.goto(path);
    const footer = page.locator("footer.site-footer");
    await expect(footer.getByRole("link", { name: "Instagram" }), path).toHaveAttribute(
      "href",
      "https://www.instagram.com/cne.andrei_barseanu",
    );
    await expect(footer.getByRole("link", { name: "TikTok" }), path).toHaveAttribute(
      "href",
      "https://www.tiktok.com/@cne.andrei_barseanu",
    );
  }
});
