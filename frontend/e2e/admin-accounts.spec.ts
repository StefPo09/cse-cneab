import { expect, test, type Page, type Route } from "@playwright/test";

const account = (id: number, username: string, role: string) => ({
  id, code: `user_${id}`, username, first_name: username, last_name: "", email: null,
  role, member_id: null, is_active: true, must_change_password: false, receives_contact: false,
});

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** An API that refuses account changes until the administrator confirms. */
async function stubAccounts(page: Page) {
  let confirmed = false;
  const sent: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (request.method() !== "GET") sent.push(`${request.method()} ${path}`);
    if (path === "/auth/me") {
      return json(route, { username: "admin", display_name: "Admin", role: "admin", member_id: null });
    }
    if (path === "/users") return json(route, [account(1, "admin", "admin"), account(2, "coleg", "user")]);
    if (path === "/users/two-factor") return json(route, { enabled_user_ids: [], pending: [] });
    if (path === "/security/confirm") {
      confirmed = true;
      return route.fulfill({ status: 204 });
    }
    if (path === "/users/2") {
      return confirmed
        ? json(route, account(2, "coleg", "admin"))
        : json(route, { detail: "Confirmă-ți identitatea înainte de această schimbare." }, 403);
    }
    return json(route, []);
  });
  await page.goto("/admin#conturi");
  return sent;
}

test("an account change asks for the administrator's password and then goes through", async ({ page }) => {
  const sent = await stubAccounts(page);
  const role = page.getByRole("article", { name: "Cont coleg" }).getByRole("combobox", { name: /^Rol/ });

  await role.selectOption("admin");
  await expect(page.getByRole("alert").filter({ hasText: "Completează parola ta" })).toBeVisible();
  await expect(page.getByLabel("Parola ta")).toBeFocused();

  await page.getByLabel("Parola ta").fill("parola-de-test");
  await role.selectOption("admin");
  await expect(page.getByRole("status").filter({ hasText: "Rolul a fost actualizat." })).toBeVisible();
  expect(sent).toEqual(["PATCH /users/2", "PATCH /users/2", "POST /security/confirm", "PATCH /users/2"]);
});
