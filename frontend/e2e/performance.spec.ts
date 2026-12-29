/**
 * Bundle budgets and a smoke test of the key pages (reference/monitoring.md).
 *
 * The sizes come from the production build and do not depend on how fast the
 * machine is. After an intended change: UPDATE_BUDGETS=1 and commit the file.
 */
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { expect, test } from "@playwright/test";
import type { APIRequestContext } from "@playwright/test";

import { feedPage } from "./feed";
import { checkBudgets, type Budgets } from "./support/budgets";

const BUDGETS_FILE = path.join(__dirname, "support", "performance-budgets.json");
const CHUNKS = path.join(__dirname, "..", ".next", "static", "chunks");
const ROUTES = [
  "/", "/noutati", "/evenimente", "/documente", "/sondaje", "/echipa",
  "/cautare", "/admin/login", "/admin",
];
const ALL_CHUNKS = "all JavaScript";

const kilobytes = (bytes: number) => Math.round(bytes / 102.4) / 10;
const compressed = (content: Buffer) => gzipSync(content, { level: 9 }).length;

/** The scripts the page's HTML asks for, before anything is opened or hovered. */
async function initialJavaScript(request: APIRequestContext, route: string) {
  const html = await (await request.get(route)).text();
  const sources = new Set(
    [...html.matchAll(/<script\b[^>]*>/g)]
      .filter(([tag]) => !/\bnomodule\b/i.test(tag))
      .flatMap(([tag]) => tag.match(/\bsrc="(\/_next\/static\/[^"]+)"/)?.[1] ?? []),
  );
  expect(sources.size, `${route} has no scripts, so nothing would be measured`).toBeGreaterThan(0);
  let total = 0;
  for (const source of sources) total += compressed(await (await request.get(source)).body());
  return total;
}

function allChunks() {
  return readdirSync(CHUNKS, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".js"))
    .reduce((total, file) => total + compressed(readFileSync(path.join(CHUNKS, file))), 0);
}

test("performance: JavaScript stays within the bundle budgets", async ({ request }) => {
  const measured: Record<string, number> = {};
  for (const route of ROUTES) measured[route] = kilobytes(await initialJavaScript(request, route));
  measured[ALL_CHUNKS] = kilobytes(allChunks());

  const budgets = JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as Budgets;
  if (process.env.UPDATE_BUDGETS) {
    writeFileSync(BUDGETS_FILE, `${JSON.stringify({ ...budgets, kilobytes: measured }, null, 2)}\n`);
    return;
  }
  const { report, failures } = checkBudgets(budgets, measured);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bundle budgets (gzip)\n\n${report}\n`);
  }
  expect(failures, failures.join("\n")).toEqual([]);
});

test("performance: a regression names the page, the size and the limit", async () => {
  const budgets = { allowancePercent: 10, kilobytes: { "/": 100, "/gone": 50 } };
  expect(checkBudgets(budgets, { "/": 110, "/gone": 50 }).failures).toEqual([]);
  expect(checkBudgets(budgets, { "/": 111, "/new": 1 }).failures).toEqual([
    "/: 111 KB of JavaScript, over the limit of 110 KB (baseline 100 KB)",
    "/new: no budget yet; run with UPDATE_BUDGETS=1",
    "/gone: has a budget but was not measured",
  ]);
});

// Generous on purpose: this catches a page that hangs or jumps around, not a few
// milliseconds on a shared runner. Real speed is measured from real visitors.
for (const route of ["/", "/noutati", "/evenimente", "/admin/login"]) {
  test(`performance: ${route} loads and stays still`, async ({ page }) => {
    await page.route("**/api/v1/**", (request) => request.fulfill({ json: feedPage() }));
    await page.addInitScript(() => {
      const target = window as unknown as { shift: number };
      target.shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const layout = entry as unknown as { value: number; hadRecentInput: boolean };
          if (!layout.hadRecentInput) target.shift += layout.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const { loaded, shift } = await page.evaluate(() => ({
      loaded: performance.getEntriesByType("navigation")[0].duration,
      shift: (window as unknown as { shift: number }).shift,
    }));
    expect(loaded, `${route} took ${Math.round(loaded)} ms to load`).toBeLessThan(15_000);
    expect(shift, `${route} shifted by ${shift.toFixed(3)}`).toBeLessThan(0.25);
  });
}
