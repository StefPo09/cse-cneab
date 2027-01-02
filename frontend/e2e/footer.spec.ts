import { expect, test } from "@playwright/test";

const pages = [
  "/",
  "/noutati",
  "/noutati/noutate-de-distribuit",
  "/rezultate",
  "/rezultate/rezultat-de-distribuit",
  "/evenimente",
  "/evenimente/eveniment-de-distribuit",
  "/documente",
  "/sondaje",
  "/echipa",
  "/echipa/1",
  "/cautare",
  "/contact",
  "/implica-te",
  "/intrebari-frecvente",
  "/confidentialitate",
  "/ip-blocat",
];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 503, body: "" }));
});

for (const path of pages) {
  test(`the footer of ${path} gives the contact details`, async ({ page }) => {
    await page.goto(path);
    const footer = page.locator("footer");

    await expect(footer.getByText("Brașov, str. Lungă 198, jud. Brașov, 500059")).toBeVisible();
    // The floor and room are only on the contact page.
    await expect(footer).not.toContainText("Sala A2");
    await expect(footer.getByRole("link", { name: "contact@csecneab.ro" })).toHaveAttribute(
      "href",
      "mailto:contact@csecneab.ro",
    );
    await expect(footer.getByRole("link", { name: "(+40) 742 583 105" })).toHaveAttribute(
      "href",
      "tel:+40742583105",
    );
  });
}

test("the footer address opens the mail app chooser on a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/confidentialitate");

  await page
    .locator("footer")
    .getByRole("link", { name: "contact@csecneab.ro" })
    .click();

  const dialog = page.getByRole("dialog", { name: "Cu ce trimiți e-mailul?" });
  await expect(dialog.getByRole("link", { name: "Gmail" })).toHaveAttribute(
    "href",
    "https://mail.google.com/mail/?view=cm&fs=1&to=contact%40csecneab.ro",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
