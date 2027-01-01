import { expect, test, type Page } from "@playwright/test";

const member = {
  id: 7,
  name: "Membru Contact",
  position: "Secretar",
  bio: null,
  responsibilities: null,
  projects: null,
  achievements: null,
  contact_email: "membru+bex@example.org",
  contact_url: null,
  photo_url: null,
  photo_alt: null,
  display_order: 1,
  is_active: true,
  updated_at: "2026-01-01T00:00:00Z",
};

async function openChooser(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(route.request().url().endsWith("/team-members/7") ? member : {}),
    }),
  );
  await page.goto("/echipa/7");
  const trigger = page.getByRole("link", { name: "Trimite e-mail" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Cu ce trimiți e-mailul?" });
  await expect(dialog).toBeVisible();
  return { trigger, dialog };
}

test("writing to a BEx member asks which mail app to open", async ({ page }) => {
  const { dialog } = await openChooser(page);
  const address = "membru%2Bbex%40example.org";

  await expect(dialog.getByRole("link", { name: "Gmail" })).toHaveAttribute(
    "href",
    `https://mail.google.com/mail/?view=cm&fs=1&to=${address}`,
  );
  await expect(dialog.getByRole("link", { name: "Outlook" })).toHaveAttribute(
    "href",
    `https://outlook.live.com/mail/0/deeplink/compose?to=${address}`,
  );
  await expect(dialog.getByRole("link", { name: "Yahoo Mail" })).toHaveAttribute(
    "href",
    `https://compose.mail.yahoo.com/?to=${address}`,
  );
  await expect(
    dialog.getByRole("link", { name: "Altă aplicație de pe dispozitiv" }),
  ).toHaveAttribute("href", "mailto:membru+bex@example.org");
});

test("the mail app chooser copies the address and closes", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { trigger, dialog } = await openChooser(page);

  await dialog.getByRole("button", { name: "Copiază adresa" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Adresa a fost copiată.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(member.contact_email);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await trigger.click();
  await expect(dialog.getByRole("status")).toBeEmpty();
  await dialog.getByRole("button", { name: "Renunță" }).click();
  await expect(dialog).toBeHidden();

  await trigger.click();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
});

test("choosing a web mail app opens it in a new tab", async ({ page, context }) => {
  await context.route("https://mail.google.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<title>Gmail</title>" }),
  );
  const { dialog } = await openChooser(page);

  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    dialog.getByRole("link", { name: "Gmail" }).click(),
  ]);

  await expect(tab).toHaveURL(/^https:\/\/mail\.google\.com\/mail\/\?view=cm/);
  await expect(dialog).toBeHidden();
});

test("a refused copy says to copy the address by hand", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("refused")) },
    });
  });
  const { dialog } = await openChooser(page);

  await dialog.getByRole("button", { name: "Copiază adresa" }).click();

  await expect(dialog.getByRole("status")).toHaveText(
    "Adresa nu a putut fi copiată. Selecteaz-o și copiaz-o manual.",
  );
  await expect(dialog.getByText(member.contact_email, { exact: true })).toBeVisible();
});
