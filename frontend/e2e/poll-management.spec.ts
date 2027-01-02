import { expect, test } from "@playwright/test";

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

for (const role of ["admin", "president", "vice_president", "secretary"]) {
  test(`polls: the ${role} edits and deletes a poll in its own section`, async ({ page }) => {
    let polls = [
      {
        id: 7,
        question: "Ce alegem?",
        description: null,
        status: "open",
        opens_at: "2035-01-01T08:00:00Z",
        closes_at: "2035-01-02T08:00:00Z",
        has_voted: false,
        voted_option_id: null,
        options: [
          { id: 1, text: "Da", vote_count: 0 },
          { id: 2, text: "Nu", vote_count: 0 },
        ],
      },
    ];
    const changes: { method: string; body: Record<string, unknown> | null }[] = [];
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
      const method = route.request().method();
      if (path === "/auth/me") {
        return route.fulfill(
          json({ username: "ci", display_name: "Membru CI", role, member_id: null, must_change_password: false }),
        );
      }
      if (path === "/polls/7" && method === "PATCH") {
        const body = route.request().postDataJSON();
        changes.push({ method, body });
        polls = [{ ...polls[0], ...body }];
        return route.fulfill(json(polls[0]));
      }
      if (path === "/polls/7" && method === "DELETE") {
        changes.push({ method, body: null });
        polls = [];
        return route.fulfill({ status: 204 });
      }
      return route.fulfill(json(path === "/polls" ? polls : []));
    });

    await page.goto("/admin#sondaje");
    const section = page.locator("#sondaje");
    const panel = section.locator("details");
    await panel.locator("summary").click();
    await panel.getByLabel("Întrebare").fill("Ce alegem azi?");
    await panel.getByRole("button", { name: "Salvează sondajul" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Sondajul a fost actualizat." })).toBeVisible();
    // The times go back exactly as they came, whatever the browser's time zone.
    expect(changes[0].body).toMatchObject({
      question: "Ce alegem azi?",
      opens_at: "2035-01-01T08:00:00.000Z",
      closes_at: "2035-01-02T08:00:00.000Z",
    });

    page.on("dialog", (dialog) => void dialog.accept());
    await panel.getByRole("button", { name: "Șterge sondajul" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Sondajul a fost șters." })).toBeVisible();
    await expect(section.getByText("Nu există sondaje încă.")).toBeVisible();
    expect(changes.map((change) => change.method)).toEqual(["PATCH", "DELETE"]);
  });
}
