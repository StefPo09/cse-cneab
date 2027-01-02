import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import fixtures from "./event-fixtures.json";
import { feedPage } from "./feed";

const open = fixtures["eveniment-deschis"];
const cancelled = fixtures["eveniment-anulat"];

// A visitor far from Romania still sees the times of the event in Romania.
test.use({ timezoneId: "America/New_York" });

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** The events feed, filtered as the server would; everything here is upcoming. */
function eventsFeed(url: string, events: (typeof open | typeof cancelled)[]) {
  const asked = new URL(url).searchParams;
  const items = events.filter(
    (event) =>
      asked.get("when") !== "past" &&
      (!asked.get("category") || event.category === asked.get("category")),
  );
  return json({
    ...feedPage(items.map((event) => ({ ...event, summary: event.description }))),
    categories: events.map((event) => event.category),
  });
}

async function stubEventList(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(eventsFeed(route.request().url(), [open, cancelled])),
  );
}

test("event cards show status, category and Romanian time", async ({ page }) => {
  await stubEventList(page);
  await page.goto("/evenimente");

  const card = page.locator("article", { hasText: open.title });
  await expect(card).toContainText("Urmează");
  await expect(card).toContainText("Reprogramat");
  await expect(card).toContainText("Voluntariat");
  await expect(card).toContainText("10 iulie 2099, 12:00–14:30");

  const cancelledCard = page.locator("article", { hasText: cancelled.title });
  await expect(cancelledCard).toContainText("Anulat");
  await expect(cancelledCard).not.toContainText("Urmează");
});

test("events can be filtered by category in the list and the calendar", async ({ page }) => {
  await stubEventList(page);
  await page.goto("/evenimente");

  await page.getByRole("combobox", { name: "Categorie" }).selectOption("competition");
  await expect(page.getByRole("link", { name: cancelled.title, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: open.title, exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await expect(page.getByRole("region", { name: "Zilele lunii" })).toBeVisible();
});

test("event page explains participation and links out safely", async ({ page }) => {
  await page.goto(`/evenimente/${open.slug}`);

  await expect(page.getByRole("note")).toContainText("reprogramat");
  await expect(page.getByRole("note")).toContainText("Mutat din iunie.");
  await expect(page.locator("article")).toContainText("Pentru cine: Elevii claselor a XI-a");
  await expect(page.locator("article")).toContainText("Termen de înscriere:");

  for (const [name, href] of [
    [/Înscrie-te pe un site extern/, open.registration_url],
    [/Informații oficiale/, open.info_url],
  ] as const) {
    const link = page.getByRole("link", { name });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  await expect(page.getByRole("link", { name: open.organiser_contact })).toHaveAttribute(
    "href",
    `mailto:${open.organiser_contact}`,
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    new RegExp(`/evenimente/${open.slug}$`),
  );
});

test("calendar exports use the time in Romania", async ({ page }) => {
  await page.goto(`/evenimente/${open.slug}`);

  const google = page.getByRole("link", { name: /Google Calendar/ });
  const url = new URL((await google.getAttribute("href")) ?? "");
  expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
  expect(url.searchParams.get("action")).toBe("TEMPLATE");
  expect(url.searchParams.get("text")).toBe(open.title);
  // Summer time: three hours ahead of UTC.
  expect(url.searchParams.get("dates")).toBe("20990710T090000Z/20990710T113000Z");
  expect(url.searchParams.get("ctz")).toBe("Europe/Bucharest");
  expect(url.searchParams.get("location")).toBe(open.location);
  expect(url.searchParams.get("details")).toContain(open.description);
  expect(url.searchParams.get("details")).toContain(`/evenimente/${open.slug}`);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /\.ics/ }).click();
  const file = readFileSync(await (await download).path(), "utf8");
  expect(file).toContain("DTSTART:20990710T090000Z");
  expect(file).toContain("DTEND:20990710T113000Z");
});

test("a cancelled event keeps its page but offers no way to join", async ({ page }) => {
  await page.goto(`/evenimente/${cancelled.slug}`);

  await expect(page).toHaveTitle(new RegExp(`^Anulat: ${cancelled.title}`));
  await expect(page.getByRole("note")).toContainText("Acest eveniment a fost anulat.");
  await expect(page.getByRole("note")).toContainText("Sala nu mai este disponibilă.");
  await expect(page.getByRole("link", { name: /Înscrie-te/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Google Calendar/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /calendar/i })).toHaveCount(0);
});

test("event page fits a phone and its actions work from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`/evenimente/${open.slug}`);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const register = page.getByRole("link", { name: /Înscrie-te/ });
  await register.focus();
  await expect(register).toBeFocused();
});

test("admin saves registration details and sees why they were refused", async ({ page }) => {
  let sent: Record<string, unknown> = {};
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(
        json({ username: "admin", display_name: "Admin", role: "admin", member_id: null }),
      );
    }
    if (path.endsWith("/events") && request.method() === "POST") {
      sent = request.postDataJSON();
      return route.fulfill(
        json({ detail: "Termenul de înscriere nu poate fi după eveniment." }, 422),
      );
    }
    return route.fulfill(json([]));
  });
  await page.goto("/admin#evenimente");

  const form = page.locator("#evenimente form").first();
  await expect(form.getByLabel(/Link extern de înscriere/)).toHaveCount(0);
  await form.getByLabel("Titlul evenimentului").fill("Bal");
  await form.getByLabel(/Începe la/).fill("2099-01-10T18:00");
  await form.getByLabel("Descriere", { exact: true }).fill("Seara balului.");
  await form.locator('select[name="registration"]').selectOption("required");
  await form.getByLabel(/Link extern de înscriere/).fill("https://forms.example.com/bal");
  await form.getByLabel(/Termen de înscriere/).fill("2099-01-11T10:00");
  await form.getByRole("button", { name: "Adaugă eveniment" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Termenul" })).toBeVisible();
  expect(sent).toMatchObject({
    starts_at: "2099-01-10T18:00",
    registration: "required",
    registration_url: "https://forms.example.com/bal",
    registration_deadline: "2099-01-11T10:00",
    category: null,
  });
});

test("a passed deadline closes registration, and winter time is exported", async ({ page }) => {
  await page.goto("/evenimente/eveniment-termen");

  await expect(page.locator("article")).toContainText("Termenul de înscriere a trecut.");
  await expect(page.getByRole("link", { name: /Înscrie-te/ })).toHaveCount(0);
  // Winter time is two hours ahead of UTC; without an end the entry lasts an hour.
  const href = await page.getByRole("link", { name: /Google Calendar/ }).getAttribute("href");
  expect(new URL(href ?? "").searchParams.get("dates")).toBe(
    "20990120T080000Z/20990120T090000Z",
  );
});

test("a finished event no longer asks anyone to register", async ({ page }) => {
  await page.goto("/evenimente/eveniment-trecut");

  await expect(page.locator("article")).toContainText("Încheiat");
  await expect(page.locator("article")).not.toContainText("Participare");
  await expect(page.getByRole("link", { name: /Înscrie-te/ })).toHaveCount(0);
});

test("the homepage and the calendar mark a cancelled event", async ({ page }) => {
  // A few days before it, so it is upcoming and in the month the calendar opens on.
  await page.clock.setFixedTime("2099-01-10T12:00:00Z");
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(
      route.request().url().includes("/events/")
        ? eventsFeed(route.request().url(), [cancelled])
        : json(route.request().url().includes("/feed") ? feedPage() : []),
    ),
  );

  await page.goto("/");
  const entry = page.locator("article", { hasText: cancelled.title });
  await expect(entry.getByText("Anulat", { exact: true })).toBeVisible();

  await page.goto("/evenimente");
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await expect(page.getByRole("link", { name: `Anulat: ${cancelled.title}` })).toBeVisible();
});

test("admin explains a rescheduled event from the edit form", async ({ page }) => {
  let sent: Record<string, unknown> = {};
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(
        json({ username: "admin", display_name: "Admin", role: "admin", member_id: null }),
      );
    }
    if (request.method() === "PATCH") {
      sent = request.postDataJSON();
      return route.fulfill(json(open));
    }
    return route.fulfill(json(path.endsWith("/events") ? [open] : []));
  });
  await page.goto("/admin#evenimente");

  const section = page.locator("#evenimente");
  await section.getByText("Editează").click();
  const form = section.locator("details form");
  await expect(form.getByLabel(/Începe la/)).toHaveValue("2099-07-10T12:00");
  await expect(form.getByLabel(/Link extern de înscriere/)).toHaveValue(open.registration_url);
  await form.getByLabel(/Explicație publică/).fill("Se ține o săptămână mai târziu.");
  await form.locator('select[name="registration"]').selectOption("not_required");
  await form.getByRole("button", { name: "Salvează" }).click();

  await expect(page.getByRole("status")).toContainText("Evenimentul a fost actualizat.");
  expect(sent).toMatchObject({
    rescheduled: true,
    change_note: "Se ține o săptămână mai târziu.",
    registration: "not_required",
    registration_url: null,
    registration_deadline: null,
    category: "volunteering",
    starts_at: "2099-07-10T12:00",
  });
});

test("a vice-president changes, edits and deletes events, but adds none", async ({ page }) => {
  const sent: { method: string; body: unknown }[] = [];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill(
        json({ username: "vice", display_name: "Vice", role: "vice_president", member_id: null }),
      );
    }
    if (request.method() === "PATCH" || request.method() === "DELETE") {
      sent.push({ method: request.method(), body: request.postDataJSON() });
      return route.fulfill(json(open));
    }
    return route.fulfill(json(path.endsWith("/events") ? [open] : []));
  });
  await page.goto("/admin#evenimente");

  const section = page.locator("#evenimente");
  const state = section.getByLabel("Statusul evenimentului");
  await expect(state.locator("option")).toHaveText([
    "Publicat",
    "Ciornă",
    "Anulat (vizibil public)",
    "Anulat",
  ]);
  await expect(section.getByRole("button", { name: "Adaugă eveniment" })).toHaveCount(0);

  await state.selectOption({ label: "Anulat" });
  await expect(page.getByRole("status")).toContainText("Statusul evenimentului a fost schimbat.");

  await section.getByText("Editează").click();
  // Vice-presidents may not upload files, so the library is not offered.
  await expect(section.getByRole("button", { name: /bibliotecă/ })).toHaveCount(0);
  await section.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByRole("status")).toContainText("Evenimentul a fost actualizat.");

  page.once("dialog", (dialog) => void dialog.accept());
  await section.getByRole("button", { name: "Șterge" }).click();
  await expect(page.getByRole("status")).toContainText("Evenimentul a fost șters.");

  expect(sent.map((request) => request.method)).toEqual(["PATCH", "PATCH", "DELETE"]);
  expect(sent[0].body).toEqual({ status: "archived" });
});
