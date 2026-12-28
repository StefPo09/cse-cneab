// Answers the server-side fetches of the detail pages during browser tests;
// requests made by the browser itself are stubbed with `page.route`.
// Tests can change an answer with PUT /__stub and read what was asked with GET.
import { createServer } from "node:http";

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
  "/api/v1/posts/by-slug/rezultat-de-distribuit?type=impact": post(
    "rezultat-de-distribuit", "Rezultat de distribuit", "impact", null),
  "/api/v1/events/by-slug/eveniment-de-distribuit": event(
    "eveniment-de-distribuit", "Eveniment de distribuit", null),
  // Crawlers need HTTPS, so this cover must be replaced by the logo.
  "/api/v1/events/by-slug/eveniment-cu-imagine-nesigura": event(
    "eveniment-cu-imagine-nesigura", "Eveniment cu imagine nesigură", "http://example.com/a.jpg"),
};

/** Answers set by a test: path below /api/v1 -> { status, body }. */
const answers = new Map();
/** Every request the Next server made, with the cookies it sent. */
const requests = [];

const USERS = {
  admin: { role: "admin", must_change_password: false },
  user: { role: "user", must_change_password: false },
  temporary: { role: "admin", must_change_password: true },
};

createServer(async (request, response) => {
  const send = (status, body) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  };
  const { pathname } = new URL(request.url, "http://stub");

  if (pathname === "/__stub" && request.method === "PUT") {
    let text = "";
    for await (const chunk of request) text += chunk;
    const { path, status = 200, body } = JSON.parse(text);
    answers.set(path, { status, body });
    return send(200, {});
  }
  if (pathname === "/__stub") return send(200, requests);
  if (pathname === "/") return send(200, {}); // the readiness check

  const path = pathname.replace(/^\/api\/v1/, "");
  const cookie = request.headers.cookie ?? "";
  requests.push({ path, cookie });

  if (path === "/auth/me") {
    const user = USERS[/cse_admin_session=([^;]+)/.exec(cookie)?.[1]];
    return user ? send(200, user) : send(401, {});
  }
  const answer = answers.get(path);
  if (answer) return send(answer.status, answer.body);
  if (items[request.url]) return send(200, items[request.url]);
  const isList = /^\/(posts|events|team-members)$/.test(path);
  return send(isList ? 200 : 404, isList ? [] : { detail: "Not found" });
}).listen(Number(process.env.E2E_STUB_PORT ?? 3011), "127.0.0.1");
