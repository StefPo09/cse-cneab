import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

async function stubPublicRequests(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/_next/image**", (route) => route.abort());
}

const destinations = [
  "/",
  "/#trimite-idee",
  "/#trimite-sesizare",
  "/cautare",
  "/confidentialitate",
  "/documente",
  "/echipa",
  "/evenimente",
  "/implica-te",
  "/noutati",
  "/rezultate",
  "/sondaje",
];

test("get involved guide renders with a clear structure and working links", async ({
  page,
  request,
}) => {
  await stubPublicRequests(page);
  await page.goto("/implica-te");

  await expect(page).toHaveTitle("Implică-te | Consiliul Școlar al Elevilor CNEAB");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Implică-te");
  await expect(
    page.getByRole("region", { name: "Nu știi de unde să începi?" }).getByRole("link"),
  ).toHaveCount(4);
  await expect(page.getByRole("region", { name: "Ce se întâmplă după ce trimiți" })).toContainText(
    "Nu există un termen de răspuns stabilit.",
  );

  const hrefs = await page
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  // The footer's e-mail, phone and social links lead off the site.
  const contacts = [
    "mailto:contact@csecneab.ro",
    "tel:+40742583105",
    "https://www.instagram.com/cne.andrei_barseanu",
    "https://www.tiktok.com/@cne.andrei_barseanu",
  ];
  const pageLinks = hrefs.filter((href) => !contacts.includes(href));
  expect(pageLinks.filter((href) => !destinations.includes(href))).toEqual([]);
  for (const path of new Set(pageLinks.map((href) => href.split("#")[0]))) {
    expect((await request.get(path)).ok(), `${path} should be available`).toBeTruthy();
  }
});

test("get involved guide leads to the existing idea and complaint forms", async ({ page }) => {
  await stubPublicRequests(page);

  for (const [action, id] of [
    ["Trimite o idee sau o întrebare", "#trimite-idee"],
    ["Trimite o sesizare", "#trimite-sesizare"],
  ]) {
    await page.goto("/implica-te");
    await page.getByRole("link", { name: action, exact: true }).click();
    await expect(page).toHaveURL(`/${id}`);
    await expect(page.locator(id)).toBeInViewport();
  }
});

test("get involved guide is linked from the homepage on desktop and mobile", async ({ page }) => {
  await stubPublicRequests(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");

  for (const name of ["Navigare principală", "Navigare subsol"]) {
    await expect(
      page.getByRole("navigation", { name }).getByRole("link", { name: "Implică-te" }),
    ).toHaveAttribute("href", "/implica-te");
  }
  await page.getByRole("link", { name: "Cum te poți implica" }).click();
  await expect(page).toHaveURL("/implica-te");

  await page.setViewportSize({ width: 320, height: 700 });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.goto("/");
  const mobile = page.locator('nav[aria-label="Navigare mobilă"]');
  await page.locator("details").filter({ has: mobile }).locator("summary").click();
  await mobile.getByRole("link", { name: "Implică-te" }).click();
  await expect(page).toHaveURL("/implica-te");
});
