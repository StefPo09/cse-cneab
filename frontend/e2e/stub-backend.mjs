// Stands in for the API where pages fetch it on the server, out of reach of
// `page.route`. Browser requests are still stubbed by each test.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const events = JSON.parse(
  readFileSync(new URL("./event-fixtures.json", import.meta.url), "utf8"),
);

createServer((request, response) => {
  const slug = request.url?.match(/^\/api\/v1\/events\/by-slug\/([a-z0-9-]+)$/)?.[1];
  const event = slug ? events[slug] : undefined;
  const found = event ?? (request.url === "/" ? {} : undefined);
  response.writeHead(found ? 200 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(found ?? { detail: "Not found" }));
}).listen(3019, "127.0.0.1");
