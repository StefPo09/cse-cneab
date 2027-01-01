import { expect, test } from "@playwright/test";

const POLICY = "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

for (const path of ["/", "/admin/login", "/documente"]) {
  test(`security headers: ${path} cannot be framed by another site`, async ({ request }) => {
    const headers = (await request.get(path)).headers();

    expect(headers["content-security-policy"]).toBe(POLICY);
    expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
  });
}

test("security headers: uploads get no page policy, so the PDF preview still works", async ({ request }) => {
  const headers = (await request.get("/api/v1/media/files/missing.pdf")).headers();

  expect(headers["content-security-policy"]).toBeUndefined();
});
