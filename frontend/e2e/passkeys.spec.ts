import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const staff = {
  username: "ci-admin",
  display_name: "Administrator CI",
  role: "admin",
  member_id: null,
  must_change_password: false,
};

// base64url of 32 and 16 bytes; the stubbed server does not check them.
const challenge = "Y2hhbGxlbmdlLWZvci10aGUtcGFzc2tleS10ZXN0cy0";
const userHandle = "dXNlci1oYW5kbGUtMDAwMQ";

const loginOptions = {
  ceremony_id: "login-ceremony",
  public_key: {
    challenge,
    rpId: "localhost",
    userVerification: "required",
    allowCredentials: [],
    timeout: 60000,
  },
};

const passkey = {
  id: 7,
  label: "Telefonul meu",
  transports: ["internal", "hybrid"],
  backup_eligible: true,
  backed_up: true,
  created_at: "2026-12-01T10:00:00Z",
  last_used_at: null,
};

const session = (ref: string, current: boolean, browser: string) => ({
  ref,
  current,
  method: current ? "passkey" : "password",
  browser,
  created_at: "2026-12-28T10:00:00Z",
  last_seen_at: "2026-12-28T10:05:00Z",
});

async function signedOut(page: Page) {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill(json({ detail: "Autentificarea este necesară." }, 401)),
  );
  await page.route("**/api/v1/auth/passkey/options", (route) =>
    route.fulfill(json(loginOptions)),
  );
}

const apiPath = (route: Route) =>
  new URL(route.request().url()).pathname.replace("/api/v1", "");

test("a passkey added in the panel signs in with a virtual authenticator", async ({
  page,
  baseURL,
}) => {
  // WebAuthn needs a domain name, so localhost rather than 127.0.0.1.
  const site = baseURL!.replace("127.0.0.1", "localhost");
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  let signedIn = true;
  let registered: { id: string; response: Record<string, unknown> } | undefined;
  let assertion: { id: string; response: Record<string, unknown> } | undefined;
  await page.route("**/api/v1/**", async (route) => {
    const path = apiPath(route);
    const method = route.request().method();
    if (path === "/auth/me") {
      return route.fulfill(signedIn ? json(staff) : json({ detail: "Fără sesiune." }, 401));
    }
    if (path === "/security") {
      return route.fulfill(
        json({
          passkeys: registered ? [passkey] : [],
          sessions: [session("a", true, "Chrome pe Windows")],
          confirmed_until: "2030-01-01T00:00:00Z",
        }),
      );
    }
    if (path === "/security/passkeys/options") {
      return route.fulfill(
        json({
          ceremony_id: "register-ceremony",
          public_key: {
            challenge,
            rp: { id: "localhost", name: "CȘE CNEAB" },
            user: { id: userHandle, name: "ci-admin", displayName: "Administrator CI" },
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
            excludeCredentials: [],
          },
        }),
      );
    }
    if (path === "/security/passkeys" && method === "POST") {
      registered = route.request().postDataJSON().credential;
      return route.fulfill(json(passkey, 201));
    }
    if (path === "/auth/passkey/options") return route.fulfill(json(loginOptions));
    if (path === "/auth/passkey/verify") {
      assertion = route.request().postDataJSON().credential;
      signedIn = true;
      return route.fulfill(json(staff));
    }
    return route.fulfill(json([]));
  });

  await page.goto(`${site}/admin#securitate`);
  await page.getByLabel("Numele noului passkey").fill("Telefonul meu");
  await page.getByRole("button", { name: "Adaugă passkey" }).click();
  await expect(page.getByRole("status")).toHaveText("Passkey-ul a fost adăugat.");
  expect(registered?.response.attestationObject).toBeTruthy();
  expect(registered?.response.transports).toContain("internal");

  signedIn = false;
  await page.goto(`${site}/admin/login`);
  await page.getByRole("button", { name: "Autentificare cu passkey" }).click();
  await expect(page).toHaveURL(`${site}/admin`);
  expect(assertion?.id).toBe(registered?.id);
  expect(assertion?.response.userHandle).toBe(userHandle);
  expect(assertion?.response.signature).toBeTruthy();
});

test("a cancelled passkey prompt leaves password login usable", async ({ page }) => {
  await signedOut(page);
  await page.addInitScript(() => {
    navigator.credentials.get = () =>
      Promise.reject(new DOMException("cancelled", "NotAllowedError"));
  });
  let passwordLogins = 0;
  await page.route("**/api/v1/auth/login", (route) => {
    passwordLogins += 1;
    return route.fulfill(json({ detail: "Parolă respinsă pentru test." }, 401));
  });
  await page.goto("/admin/login");

  const button = page.getByRole("button", { name: "Autentificare cu passkey" });
  await expect(button).toHaveCSS("cursor", "pointer");
  // Reachable with the keyboard.
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('p[role="alert"]')).toContainText("anulată sau a expirat");
  await expect(button).toBeEnabled();
  // Cancelling must never turn into a password submission.
  expect(passwordLogins).toBe(0);

  await page.getByLabel("Nume de utilizator").fill("ci-admin");
  await page.getByLabel("Parolă").fill("wrong-password");
  await page.getByRole("button", { name: "Intră în panou" }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText("Parolă respinsă pentru test.");
});

test("passkey login reports server rejection and network failure", async ({ page }) => {
  await signedOut(page);
  await page.addInitScript(() => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    navigator.credentials.get = async () =>
      ({
        id: "AQID",
        rawId: bytes,
        type: "public-key",
        response: {
          clientDataJSON: bytes,
          authenticatorData: bytes,
          signature: bytes,
          userHandle: null,
        },
      }) as unknown as Credential;
  });
  let offline = false;
  await page.route("**/api/v1/auth/passkey/verify", (route) =>
    offline
      ? route.abort()
      : route.fulfill(json({ detail: "Passkey respins pentru test." }, 401)),
  );
  await page.goto("/admin/login");
  const button = page.getByRole("button", { name: "Autentificare cu passkey" });

  await button.click();
  await expect(page.locator('p[role="alert"]')).toContainText("Passkey respins pentru test.");
  await expect(page).toHaveURL(/\/admin\/login$/);

  offline = true;
  await button.click();
  await expect(page.locator('p[role="alert"]')).toContainText("Serverul nu a putut fi contactat");
  await expect(button).toBeEnabled();
});

test("a browser without passkeys is told to use the password", async ({ page }) => {
  await signedOut(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, "PublicKeyCredential", { value: undefined });
  });
  await page.goto("/admin/login");

  await expect(page.getByText("Browserul tău nu acceptă passkey-uri.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Autentificare cu passkey" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Intră în panou" })).toBeEnabled();
});

test("the security section manages passkeys and sessions after confirmation", async ({
  page,
}) => {
  let confirmedUntil: string | null = null;
  let passkeys = [passkey];
  let sessions = [
    session("this", true, "Chrome pe Windows"),
    session("other", false, "Safari pe iPhone"),
    session("third", false, "Firefox pe Linux"),
  ];
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = apiPath(route);
    const method = route.request().method();
    if (method !== "GET") calls.push(`${method} ${path}`);
    if (path === "/auth/me") return route.fulfill(json(staff));
    if (path === "/security") {
      return route.fulfill(json({ passkeys, sessions, confirmed_until: confirmedUntil }));
    }
    if (path === "/security/activity") {
      return route.fulfill(
        json([
          {
            id: 1,
            event: "login",
            method: "password",
            success: false,
            browser: "Edge pe Windows",
            created_at: "2026-12-28T09:00:00Z",
          },
        ]),
      );
    }
    if (path === "/security/confirm") {
      if (route.request().postDataJSON().password !== "parola-corecta") {
        return route.fulfill(json({ detail: "Parola actuală este incorectă." }, 400));
      }
      confirmedUntil = "2030-01-01T00:00:00Z";
      return route.fulfill({ status: 204 });
    }
    if (method === "PATCH") {
      passkeys = [{ ...passkey, label: route.request().postDataJSON().label }];
      return route.fulfill(json(passkeys[0]));
    }
    if (path === "/security/passkeys/7") {
      passkeys = [];
      return route.fulfill({ status: 204 });
    }
    if (path === "/security/sessions/other") {
      sessions = sessions.filter((item) => item.ref !== "other");
      return route.fulfill({ status: 204 });
    }
    if (path === "/security/sessions/revoke-others") {
      sessions = sessions.filter((item) => item.current);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json([]));
  });
  await page.goto("/admin#securitate");

  await expect(page.getByText("Passkey-uri: 1 · Sesiuni active: 3")).toBeVisible();
  await expect(page.getByText("Autentificare nereușită")).toBeVisible();
  const item = page.getByRole("listitem", { name: "Passkey Telefonul meu" });
  await expect(item).toContainText("niciodată");
  await expect(item).toContainText("pe mai multe dispozitive");
  const remove = item.getByRole("button", { name: "Elimină" });
  const add = page.getByRole("button", { name: "Adaugă passkey" });
  const revokeAll = page.getByRole("button", { name: "Închide celelalte sesiuni" });
  for (const button of [remove, add, revokeAll]) await expect(button).toBeDisabled();
  // Blocked, not loading: the page says why and the cursor does not suggest waiting.
  await expect(add).toHaveCSS("cursor", "not-allowed");
  const blocked = page.getByText("Butoanele de modificare sunt blocate");
  await expect(blocked).toBeVisible();

  await page.getByLabel("Parola actuală").fill("gresita");
  await page.getByRole("button", { name: "Confirmă cu parola" }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText("Parola actuală este incorectă.");
  await page.getByLabel("Parola actuală").fill("parola-corecta");
  await page.getByRole("button", { name: "Confirmă cu parola" }).click();
  await expect(page.getByText("Identitate confirmată până la")).toBeVisible();
  for (const button of [remove, add, revokeAll]) await expect(button).toBeEnabled();
  await expect(blocked).toHaveCount(0);

  await item.getByLabel("Nume").fill("Telefon nou");
  await item.getByRole("button", { name: "Redenumește" }).click();
  const renamed = page.getByRole("listitem", { name: "Passkey Telefon nou" });
  await expect(renamed).toBeVisible();

  // Removing takes a second, explicit step.
  await renamed.getByRole("button", { name: "Elimină" }).click();
  await renamed.getByRole("button", { name: "Renunță" }).click();
  expect(calls).not.toContain("DELETE /security/passkeys/7");
  await renamed.getByRole("button", { name: "Elimină" }).click();
  await renamed.getByRole("button", { name: "Confirmă eliminarea" }).click();
  await expect(page.getByText("Nu ai niciun passkey.")).toBeVisible();

  await page
    .getByRole("listitem")
    .filter({ hasText: "Safari pe iPhone" })
    .getByRole("button", { name: "Închide sesiunea" })
    .click();
  await expect(page.getByText("Safari pe iPhone")).toHaveCount(0);
  await revokeAll.click();
  await expect(page.getByText("Firefox pe Linux")).toHaveCount(0);
  await expect(page.getByText("Passkey-uri: 0 · Sesiuni active: 1")).toBeVisible();
});

test("the administrator removes another account's passkeys", async ({ page }) => {
  let removed = 0;
  const account = {
    id: 2,
    code: "user_2",
    username: "ion.pop",
    first_name: "Ion",
    last_name: "Pop",
    email: null,
    role: "secretary",
    member_id: null,
    is_active: true,
    must_change_password: false,
  };
  await page.route("**/api/v1/**", (route) => {
    const path = apiPath(route);
    if (path === "/auth/me") return route.fulfill(json(staff));
    if (path === "/users") return route.fulfill(json([account]));
    if (path === "/users/2/passkeys") {
      removed += 1;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json([]));
  });
  await page.goto("/admin#conturi");
  const button = page
    .getByRole("article", { name: "Cont ion.pop" })
    .getByRole("button", { name: "Elimină passkey-urile" });

  page.once("dialog", (dialog) => void dialog.dismiss());
  await button.click();
  expect(removed).toBe(0);

  page.once("dialog", (dialog) => void dialog.accept());
  await button.click();
  await expect(page.getByRole("status")).toContainText("Passkey-urile au fost eliminate");
  expect(removed).toBe(1);
});
