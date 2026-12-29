// Stands in for the API behind the server renderer, which `page.route` cannot
// reach. It answers like the backend does for an anonymous visitor, and leaks a
// draft to any request that carries credentials, so a leak shows on the page.
import { createServer } from "node:http";

const port = Number(process.argv[2]);
const requests = [];

const post = (id, title, post_type, extra = {}) => ({
  id,
  slug: `articol-${id}`,
  title,
  excerpt: "Rezumat de pe server.",
  content: "Conținut de pe server.",
  cover_image_url: null,
  post_type,
  status: "published",
  // Already the next day in Romania, whatever zone renders it.
  published_at: "2026-01-01T23:30:00Z",
  created_at: "2026-01-01T23:30:00Z",
  updated_at: "2026-01-01T23:30:00Z",
  ...extra,
});

const event = (id, title, starts_at) => ({
  id,
  slug: `eveniment-${id}`,
  title,
  description: "Descriere de pe server.",
  location: "Sala de festivități",
  starts_at,
  ends_at: null,
  cover_image_url: null,
  status: "published",
  updated_at: "2026-01-01T00:00:00",
});

const member = {
  id: 1,
  name: "Membru de pe server",
  position: "Președinte",
  bio: "Biografie de pe server.",
  responsibilities: null,
  projects: null,
  achievements: null,
  contact_email: null,
  contact_url: null,
  photo_url: null,
  display_order: 1,
  is_active: true,
  updated_at: "2026-01-01T00:00:00",
};

const document = (id, title, category) => ({
  id,
  title,
  description: null,
  category,
  file_url: "https://example.com/fisier.pdf",
  file_name: "fisier.pdf",
  is_public: true,
  published_at: "2026-03-05T12:00:00",
});

/** Cards get a summary in place of the excerpt, body and status. */
const summarised = (item) => {
  const card = { ...item, summary: item.excerpt ?? item.description };
  for (const field of ["excerpt", "content", "description", "status"]) delete card[field];
  return card;
};

const feed = (items) => ({ items, next_cursor: null });

function answer(url, signedIn) {
  const type = url.searchParams.get("type");
  switch (url.pathname) {
    case "/api/v1/posts/feed": {
      const title = type === "impact" ? "Rezultat de pe server" : "Noutate de pe server";
      const posts = [post(1, title, type), post(2, `Alt articol (${type})`, type)];
      if (signedIn) posts.push(post(3, "CIORNĂ SECRETĂ", type, { status: "draft" }));
      return feed(posts.map(summarised));
    }
    case "/api/v1/events/feed":
      // Naive values, as SQLite returns them.
      return feed(
        [
          url.searchParams.get("when") === "past"
            ? event(2, "Eveniment trecut de pe server", "2001-05-01T10:00:00")
            : event(1, "Eveniment viitor de pe server", "2099-05-01T10:00:00"),
        ].map(summarised),
      );
    case "/api/v1/team-members":
      return [member];
    case "/api/v1/team-members/1":
      return member;
    case "/api/v1/team-presentation":
      return { title: "Prezentare de pe server", description: "Text de pe server.", updated_at: "2026-01-01T00:00:00" };
    case "/api/v1/documents/feed":
      return {
        ...feed([
          document(1, "Regulament de pe server", "Regulamente"),
          document(2, "Raport de pe server", "Rapoarte"),
        ]),
        categories: ["Rapoarte", "Regulamente"],
      };
    case "/api/v1/faq":
      return [
        {
          id: 1,
          question: "Întrebare de pe server?",
          answer: "Răspuns de pe server.",
          category: "about",
          display_order: 0,
          status: "published",
          created_at: "2026-01-01T23:30:00",
          updated_at: "2026-01-01T23:30:00",
        },
      ];
    default:
      return undefined;
  }
}

createServer((request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  const send = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (url.pathname === "/__requests") return send(200, requests);
  requests.push({ path: url.pathname + url.search, headers: request.headers });
  // Never answered: the renderer has to give up on its own.
  if (url.pathname === "/api/v1/team-members/999") return;
  if (url.pathname === "/api/v1/team-members/500") return send(500, { detail: "Eroare de test." });
  const body = answer(url, Boolean(request.headers.cookie || request.headers.authorization));
  return body === undefined ? send(404, { detail: "Not found" }) : send(200, body);
}).listen(port, "127.0.0.1");
