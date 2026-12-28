// Stands in for the API behind the Next server's own requests (pages rendered on
// the server, the sitemap, the session check). Browser requests to /api/v1 are
// stubbed by each test with page.route and never get here.
import { createServer } from "node:http";

/** Answers set by a test: path below /api/v1 -> { status, body }. */
const answers = new Map();
/** Every request the Next server made, with the cookies it sent. */
const requests = [];

const LISTS = new Set(["/posts", "/events", "/team-members"]);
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

  const path = pathname.replace(/^\/api\/v1/, "");
  const cookie = request.headers.cookie ?? "";
  requests.push({ path, cookie });

  if (path === "/auth/me") {
    const user = USERS[/cse_admin_session=([^;]+)/.exec(cookie)?.[1]];
    return user ? send(200, user) : send(401, {});
  }
  const answer = answers.get(path);
  if (answer) return send(answer.status, answer.body);
  return LISTS.has(path) ? send(200, []) : send(404, {});
}).listen(3011, "127.0.0.1");
