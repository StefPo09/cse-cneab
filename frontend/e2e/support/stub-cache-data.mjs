// The API as the caching tests need it: each test sets the answers with
// PUT /__stub, and GET /__stub lists what the Next server asked for.
import { createServer } from "node:http";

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
  if (/^\/(posts|events)\/feed$/.test(path)) return send(200, { items: [], next_cursor: null });
  const isList = path === "/team-members";
  return send(isList ? 200 : 404, isList ? [] : { detail: "Not found" });
}).listen(Number(process.argv[2]), "127.0.0.1");
