import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const president = {
  username: "presedinte",
  display_name: "Membru de test",
  role: "president",
  member_id: null,
};

type Stub = { method: string; path: string; body: unknown };

/** The login page, for an account that needs a second step. */
async function stubLogin(page: Page, methods: string[]) {
  const sent: Stub[] = [];
  let signedIn = false;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const body = request.postDataJSON();
    if (request.method() !== "GET") sent.push({ method: request.method(), path, body });
    if (path === "/auth/me") {
      return signedIn ? json(route, president) : json(route, { detail: "Autentificarea este necesară." }, 401);
    }
    if (path === "/auth/login") return json(route, { two_factor_required: true, methods });
    if (path === "/auth/2fa/email") return route.fulfill({ status: 202, body: "null" });
    if (path === "/auth/2fa/verify") {
      if (body.code === "000000") return json(route, { detail: "Codul este incorect sau a expirat." }, 401);
      signedIn = true;
      return json(route, president);
    }
    return json(route, []);
  });
  await page.goto("/admin/login");
  await page.getByLabel("Nume de utilizator").fill("presedinte");
  await page.getByLabel("Parolă").fill("parola-de-test");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  return sent;
}

test("two-factor login asks for a code and reports a wrong one accessibly", async ({ page }) => {
  await stubLogin(page, ["totp", "recovery"]);

  await expect(page.getByRole("heading", { name: "Pasul al doilea" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Aplicație de autentificare" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Cod primit pe e-mail" })).toHaveCount(0);
  const code = page.getByLabel("Cod de 6 cifre");
  await expect(code).toHaveAttribute("inputmode", "numeric");
  await code.fill("000000");
  await page.getByRole("button", { name: "Confirmă" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Codul este incorect" })).toBeVisible();

  await code.fill("123456");
  await page.getByRole("button", { name: "Confirmă" }).click();
  await expect(page).toHaveURL(/\/admin$/);
});

test("two-factor login sends an e-mail code only when chosen and allows a recovery code", async ({ page }) => {
  const sent = await stubLogin(page, ["totp", "email", "recovery"]);
  await expect(page.getByRole("heading", { name: "Pasul al doilea" })).toBeVisible();
  expect(sent.map((item) => item.path)).toEqual(["/auth/login"]);

  await page.getByRole("radio", { name: "Cod primit pe e-mail" }).check();
  await expect(page.getByText("protejează mai puțin")).toBeVisible();
  await page.getByRole("button", { name: "Trimite codul" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Am trimis un cod" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Poți retrimite peste/ })).toBeDisabled();

  await page.getByRole("radio", { name: "Cod de recuperare" }).check();
  await page.getByRole("textbox", { name: "Cod de recuperare" }).fill("ABCD-EFGH-IJKL-MNOP");
  await page.getByRole("button", { name: "Confirmă" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  expect(sent.at(-1)?.body).toEqual({ method: "recovery", code: "ABCD-EFGH-IJKL-MNOP" });
});

const codes = Array.from({ length: 10 }, (_, index) => `AAAA-BBBB-CCCC-DDD${index}`);

/** The panel's security section, with a small in-memory account behind it. */
async function stubSecurity(page: Page, labels: string[] = []) {
  const sent: Stub[] = [];
  let reauthenticated: string | null = null;
  let authenticators = labels.map((label, index) => ({
    id: index + 1,
    label,
    enabled_at: "2026-01-01T10:00:00Z",
    last_used_at: null,
  }));
  let sessions = [
    { id: "aaaa", browser: "Chrome pe Windows", method: "totp", created_at: "2026-01-02T10:00:00Z", current: true },
    { id: "bbbb", browser: "Safari pe iPhone", method: "password", created_at: "2026-01-01T10:00:00Z", current: false },
  ];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (method !== "GET") sent.push({ method, path, body: request.postDataJSON() });
    if (path === "/auth/me") return json(route, president);
    if (path === "/security") {
      return json(route, {
        available: true,
        email_available: true,
        enabled: authenticators.length > 0,
        email: {
          address: "presedinte@example.com",
          enabled: false,
          needs_verification: false,
          enabled_at: null,
          last_used_at: null,
        },
        authenticators,
        preferred_method: authenticators.length ? "totp" : null,
        recovery_codes_remaining: authenticators.length ? 10 : 0,
        active_sessions: sessions.length,
        reauthenticated_until: reauthenticated,
      });
    }
    if (path === "/security/sessions") return json(route, sessions);
    if (path === "/security/events") {
      return json(route, [
        { id: 1, event: "login", outcome: "failure", method: "password", browser: "Firefox pe Linux", by_admin: false, created_at: "2026-01-02T09:00:00Z" },
      ]);
    }
    if (path === "/security/reauth") {
      reauthenticated = "2099-01-01T00:00:00Z";
      return route.fulfill({ status: 204 });
    }
    if (path === "/security/totp/start") {
      return json(route, {
        id: 9,
        secret: "JBSWY3DPEHPK3PXP",
        uri: "otpauth://totp/test",
        qr: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
      });
    }
    if (path === "/security/totp/9/confirm") {
      authenticators = [{ id: 9, label: "Telefon nou", enabled_at: "2026-01-02T10:00:00Z", last_used_at: null }];
      return json(route, { recovery_codes: codes });
    }
    const removed = path.match(/^\/security\/totp\/(\d+)$/);
    if (removed && method === "DELETE") {
      authenticators = authenticators.filter((item) => item.id !== Number(removed[1]));
      return route.fulfill({ status: 204 });
    }
    if (path.startsWith("/security/sessions/") && method === "DELETE") {
      sessions = sessions.filter((item) => !path.endsWith(item.id));
      return route.fulfill({ status: 204 });
    }
    return json(route, []);
  });
  await page.goto("/admin#securitate");
  await expect(page.getByRole("heading", { name: "Securitate", level: 2 })).toBeVisible();
  return sent;
}

async function confirmIdentity(page: Page, withCode = false) {
  await page.getByLabel("Parola actuală").fill("parola-de-test");
  if (withCode) await page.getByLabel("Cod de verificare").fill("123456");
  await page.getByRole("button", { name: "Confirmă identitatea" }).click();
  await expect(page.getByText("Identitate confirmată până la")).toBeVisible();
}

test("two-factor setup shows the QR code and downloads the recovery codes once", async ({ page }) => {
  await stubSecurity(page);
  await expect(page.getByText("Autentificare în doi pași: dezactivată")).toBeVisible();
  const add = page.getByRole("button", { name: "Adaugă aplicația" });
  await expect(add).toBeDisabled();
  await confirmIdentity(page);

  await page.getByLabel("Numele aplicației sau al dispozitivului").fill("Telefon nou");
  await add.click();
  await expect(page.getByRole("img", { name: "Cod QR pentru aplicația de autentificare" })).toBeVisible();
  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  await page.getByLabel("Codul din aplicație").fill("123456");
  await page.getByRole("button", { name: "Confirmă", exact: true }).click();

  const shown = page.getByRole("region", { name: "Coduri de recuperare noi" });
  await expect(shown.getByRole("listitem")).toHaveCount(10);
  const download = page.waitForEvent("download");
  await shown.getByRole("button", { name: "Descarcă codurile (.txt)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("coduri-recuperare-cse.txt");
  const stream = await file.createReadStream();
  let text = "";
  for await (const chunk of stream) text += chunk.toString();
  for (const code of codes) expect(text).toContain(code);
  expect(text).toContain("o singură dată");

  await shown.getByRole("button", { name: "Am salvat codurile" }).click();
  await expect(page.getByText(codes[0])).toHaveCount(0);
  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("JBSWY3DP");
});

test("two-factor settings need a confirmed identity and protect the last method", async ({ page }) => {
  const sent = await stubSecurity(page, ["Telefon", "Tabletă"]);
  const remove = page.getByRole("button", { name: "Elimină Tabletă" });
  await expect(remove).toBeDisabled();
  await expect(page.getByRole("button", { name: "Dezactivează autentificarea în doi pași" })).toBeDisabled();
  await confirmIdentity(page, true);

  await remove.click();
  await expect(page.getByRole("status").filter({ hasText: "Aplicația a fost eliminată." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Elimină Telefon" })).toBeDisabled();
  await expect(page.getByText("Ultima metodă nu poate fi eliminată singură")).toBeVisible();

  await page.getByLabel("Numele aplicației sau al dispozitivului").fill("Altul");
  await page.getByRole("button", { name: "Adaugă aplicația" }).click();
  await page.getByRole("button", { name: "Renunță" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Configurarea a fost anulată." })).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ method: "DELETE", path: "/security/totp/9" });
});

test("security section lists sessions and activity and closes a session", async ({ page }) => {
  await stubSecurity(page, ["Telefon"]);
  await expect(page.getByRole("list", { name: "Activitate recentă" })).toContainText(
    "Autentificare · eșuată · parolă · Firefox pe Linux",
  );
  await expect(page.getByText("sesiunea aceasta")).toBeVisible();
  await expect(page.getByRole("button", { name: "Închide toate celelalte sesiuni" })).toBeDisabled();
  await page.getByRole("button", { name: "Închide", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sesiunea a fost închisă." })).toBeVisible();
  await expect(page.getByText("Safari pe iPhone")).toHaveCount(0);
});

test("administrator resets the second step after confirming identity", async ({ page }) => {
  const account = (id: number, username: string) => ({
    id, code: `user_${id}`, username, first_name: username, last_name: "", email: null,
    role: id === 1 ? "admin" : "president", member_id: null, is_active: true, must_change_password: false,
  });
  let confirmed = false;
  const sent: Stub[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (request.method() !== "GET") sent.push({ method: request.method(), path, body: request.postDataJSON() });
    if (path === "/auth/me") {
      return json(route, { username: "admin", display_name: "Admin", role: "admin", member_id: null });
    }
    if (path === "/users") return json(route, [account(1, "admin"), account(2, "presedinte")]);
    if (path === "/users/two-factor") return json(route, { enabled_user_ids: [2], pending: [] });
    if (path === "/security/reauth") {
      confirmed = true;
      return route.fulfill({ status: 204 });
    }
    if (path === "/users/2/two-factor-recovery") {
      return confirmed
        ? json(route, { status: "completed" })
        : json(route, { detail: "Confirmă din nou identitatea." }, 428);
    }
    return json(route, []);
  });
  await page.goto("/admin#conturi");

  await page.getByLabel("Parola ta").fill("parola-de-test");
  await page.getByLabel("Cont de recuperat").selectOption("2");
  await page.getByLabel("Motivul").fill("Telefon pierdut, verificat personal");
  await page.getByLabel("Am verificat identitatea persoanei").check();
  await page.getByRole("button", { name: "Resetează verificarea în doi pași" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Cererea a fost înregistrată." })).toBeVisible();
  expect(sent.map((item) => item.path)).toEqual([
    "/users/2/two-factor-recovery",
    "/security/reauth",
    "/users/2/two-factor-recovery",
  ]);
});
