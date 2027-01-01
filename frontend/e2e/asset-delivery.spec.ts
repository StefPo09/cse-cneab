import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { DETAIL_STUB_URL, SITE_PORT } from "./support/servers";

// How the production build sends its files (reference/asset-delivery.md).

// Set by scripts/check.py.
const PYTHON = process.env.PYTHON ?? (process.platform === "win32" ? "py" : "python3");
const APP = path.join(__dirname, "..", "src", "app");

// The rewrite's destination is fixed by the build, so these tests need the
// build that scripts/check.py makes.
test.beforeAll(() => {
  const manifest = readFileSync(path.join(__dirname, "..", ".next", "routes-manifest.json"), "utf8");
  expect(
    manifest,
    `build with BACKEND_URL=${DETAIL_STUB_URL} (python scripts/check.py asset-delivery)`,
  ).toContain(`${DETAIL_STUB_URL}/api/v1/`);
});

/** The script `scripts/deployment-smoke-check.sh` runs after a deploy. */
function runDeliveryCheck(url: string) {
  const script = path.join(__dirname, "..", "..", "scripts", "delivery_check.py");
  return new Promise<{ code: number; output: string }>((resolve) => {
    execFile(PYTHON, [script, url], { timeout: 60_000 }, (error, stdout, stderr) =>
      resolve({
        code: error ? Number(error.code) : 0,
        output: stdout + stderr || String(error),
      }),
    );
  });
}

/** Every page with a fixed address, found on disk so a new one is not missed. */
function fixedPages(folder = APP, address = ""): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "page.tsx") return [address || "/"];
    if (!entry.isDirectory() || entry.name.startsWith("[")) return [];
    return fixedPages(path.join(folder, entry.name), `${address}/${entry.name}`);
  });
}

test("delivery: the post-deploy check passes on the production build", async () => {
  const { code, output } = await runDeliveryCheck(`http://127.0.0.1:${SITE_PORT}`);

  expect(output).toContain("OK asset delivery");
  expect(code).toBe(0);
});

test("delivery: the post-deploy check names what a badly set up host gets wrong", async () => {
  // HTML kept for a year, assets neither immutable nor compressed, one missing.
  const host = createServer((request, response) => {
    const url = request.url ?? "";
    if (url.endsWith("/gone.js")) response.writeHead(404).end();
    else if (url.startsWith("/_next/static/") && !url.endsWith(".map")) {
      response.writeHead(200, { "Cache-Control": "max-age=60" }).end("x".repeat(4000));
    } else {
      response
        .writeHead(200, { "Cache-Control": "s-maxage=31536000" })
        .end('<script src="/_next/static/a.js"></script><script src="/_next/static/gone.js"></script>');
    }
  });
  await new Promise<void>((resolve) => host.listen(0, "127.0.0.1", resolve));
  try {
    const { code, output } = await runDeliveryCheck(
      `http://127.0.0.1:${(host.address() as AddressInfo).port}`,
    );

    expect(code).toBe(1);
    for (const failure of [
      "/: HTML may be reused after a deploy",
      "/: not compressed",
      "/_next/static/a.js: not cached as immutable",
      "/_next/static/a.js: not compressed",
      "/_next/static/gone.js: named by a page but answers 404",
      "/_next/static/a.js.map: source map is public",
      "/api/v1/auth/me: must be no-store",
    ]) {
      expect(output).toContain(failure);
    }
  } finally {
    host.close();
  }
});

test("delivery: no page is kept by a shared cache past a deploy", async ({ request }) => {
  const pages = fixedPages();
  expect(pages).toContain("/sondaje");

  for (const address of pages) {
    const cache = (await request.get(address)).headers()["cache-control"];
    expect(cache, address).not.toContain("s-maxage");
    expect(cache, address).not.toContain("immutable");
    expect(cache, address).toContain("must-revalidate");
  }

  // A prerendered page stays cheap to check again; a rendered one stays private.
  const first = await request.get("/sondaje");
  expect(first.headers()["cache-control"]).toBe("public, max-age=0, must-revalidate");
  const again = await request.get("/sondaje", {
    headers: { "If-None-Match": first.headers()["etag"] },
  });
  expect(again.status()).toBe(304);
  expect((await request.get("/documente")).headers()["cache-control"]).toContain("no-store");
});

test("delivery: pictures are kept for a day and text is compressed once", async ({ request }) => {
  for (const picture of ["/bex-group.jpg", "/bex-logo.png", "/bex-logo-white.png", "/cse-cneab-logo.png", "/icon-192.png", "/icon-512.png"]) {
    const response = await request.get(picture, { headers: { "Accept-Encoding": "br, gzip" } });
    expect(response.status(), picture).toBe(200);
    expect(response.headers()["cache-control"], picture).toBe(
      "public, max-age=86400, stale-while-revalidate=604800",
    );
    expect(response.headers()["content-encoding"], picture).toBeUndefined();
  }

  // SVG from `public/` and JSON passed on from the API.
  for (const address of ["/globe.svg", "/api/v1/__delivery"]) {
    const response = await request.get(address, { headers: { "Accept-Encoding": "gzip" } });
    expect(response.headers()["content-encoding"], address).toBe("gzip");
    expect(response.headers()["vary"], address).toContain("Accept-Encoding");

    const plain = await request.get(address, { headers: { "Accept-Encoding": "identity" } });
    expect(plain.headers()["content-encoding"], address).toBeUndefined();
  }
});

test("delivery: the API is one hop away on reused connections", async ({ request }) => {
  const connections = new Set<string>();
  const requests = 8;
  for (let sent = 0; sent < requests; sent += 1) {
    const response = await request.get("/api/v1/__delivery", { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("no-store");
    connections.add(response.headers()["x-stub-connection"]);
  }
  expect(connections.size).toBeLessThan(requests);

  // A proxy in front keeps idle connections for 60 s; closing first gives 502s.
  const { scripts } = JSON.parse(
    readFileSync(path.join(__dirname, "..", "package.json"), "utf8"),
  ) as { scripts: Record<string, string> };
  const timeout = Number(/--keepAliveTimeout (\d+)/.exec(scripts.start)?.[1]);
  expect(timeout).toBeGreaterThan(60_000);
});
