// Answers the server-side fetches of the detail pages during browser tests;
// requests made by the browser itself are stubbed with `page.route`.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const eventFixtures = JSON.parse(
  readFileSync(new URL("./event-fixtures.json", import.meta.url), "utf8"),
);

const base = {
  published_at: "2026-01-01T10:00:00Z",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-01T10:00:00Z",
};

const post = (slug, title, postType, cover) => ({
  ...base,
  id: 1,
  slug,
  title,
  excerpt: `Rezumat: ${title}.`,
  content: "Conținut de test.",
  cover_image_url: cover,
  post_type: postType,
  status: "published",
});

const event = (slug, title, cover) => ({
  ...base,
  id: 1,
  slug,
  title,
  description: "Descrierea evenimentului de test.",
  location: "Aula",
  starts_at: "2099-01-01T10:00:00Z",
  ends_at: null,
  cover_image_url: cover,
  status: "published",
});

const cover = "https://cneab.ro/wp/wp-content/uploads/test.jpg";

const items = {
  "/api/v1/posts/by-slug/noutate-de-distribuit?type=news": {
    ...post("noutate-de-distribuit", "Noutate de distribuit & aflată", "news", cover),
    cover_image_alt: "Elevi în curtea colegiului",
  },
  "/api/v1/posts/by-slug/anunt-expirat?type=news": {
    ...post("anunt-expirat", "Anunț expirat de test", "news", null),
    category: "important",
    tags: ["burse"],
    is_pinned: true,
    is_expired: true,
    content_updated_at: "2026-02-03T10:00:00Z",
  },
  "/api/v1/posts/by-slug/rezultat-de-distribuit?type=impact": post(
    "rezultat-de-distribuit", "Rezultat de distribuit", "impact", null),
  "/api/v1/events/by-slug/eveniment-de-distribuit": event(
    "eveniment-de-distribuit", "Eveniment de distribuit", null),
  // Crawlers need HTTPS, so this cover must be replaced by the logo.
  "/api/v1/events/by-slug/eveniment-cu-imagine-nesigura": event(
    "eveniment-cu-imagine-nesigura", "Eveniment cu imagine nesigură", "http://example.com/a.jpg"),
  ...Object.fromEntries(
    Object.entries(eventFixtures).map(([slug, fixture]) => [`/api/v1/events/by-slug/${slug}`, fixture]),
  ),
};

const connections = new WeakMap();
let connectionCount = 0;

// What e2e/asset-delivery.spec.ts asks through the site's proxy: the status and
// headers the real API gives these, and which connection carried the request.
const delivery = {
  "/api/v1/__delivery": [200, { items: "rând de test ".repeat(300) }],
  "/api/v1/auth/me": [401, { detail: "Neautentificat." }],
  "/api/v1/health/ready": [200, { status: "ok", database: "connected" }],
};

createServer((request, response) => {
  if (Object.hasOwn(delivery, request.url)) {
    if (!connections.has(request.socket)) connections.set(request.socket, ++connectionCount);
    const [status, body] = delivery[request.url];
    response.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Stub-Connection": connections.get(request.socket),
    });
    response.end(JSON.stringify(body));
    return;
  }
  const item = items[request.url];
  const isList = /^\/api\/v1\/(posts|events|documents|team-members)(\/feed)?(\?|$)/.test(request.url);
  const found = item || request.url === "/"; // "/" is the readiness check
  // Lists have no data here, so the browser loads them and `page.route` answers.
  response.writeHead(found ? 200 : isList ? 503 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(item ?? { detail: "Not available" }));
}).listen(Number(process.env.E2E_STUB_PORT ?? 3011), "127.0.0.1");
