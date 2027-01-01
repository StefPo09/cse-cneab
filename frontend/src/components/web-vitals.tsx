"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { Suspense, useEffect } from "react";

import { pageCategory, VITALS_PATH } from "@/lib/vitals";

const landingPage =
  typeof window === "undefined" ? "other" : pageCategory(window.location.pathname);
// The kinds of page shown since the load, oldest first, for browsers that
// measure the whole visit as one: there INP and CLS belong to the page on screen
// when they happened, not to the one the visitor came in on.
const visited = [{ since: 0, page: landingPage }];
const pageAt = (time: number) =>
  visited.findLast((entry) => entry.since <= time)?.page ?? landingPage;

type Metric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];

function pageOf(metric: Metric): string {
  // Where the browser detects moves inside the site, each page gets metrics of
  // its own, which name it (not in Next.js' types).
  const { navigationType, navigationURL } = metric as {
    navigationType: string;
    navigationURL?: string;
  };
  if (navigationType === "soft-navigation" && navigationURL) {
    return pageCategory(new URL(navigationURL).pathname);
  }
  return pageAt(metric.entries[0]?.startTime ?? 0);
}

const reported = new Set<string>();

const reportWebVitals: Parameters<typeof useReportWebVitals>[0] = (metric) => {
  const { name, value, id } = metric;
  if (process.env.NODE_ENV === "development") {
    const shown = name === "CLS" ? value.toFixed(3) : `${Math.round(value)} ms`;
    console.info(`[web-vitals] ${name}: ${shown} (${metric.rating})`);
    return;
  }
  // Scripts and crawlers are not visitors and would distort what real ones see.
  if (navigator.webdriver) return;
  // A metric may be reported again as it changes; it is counted once.
  if ((name !== "LCP" && name !== "INP" && name !== "CLS") || reported.has(id)) return;
  reported.add(id);
  // `keepalive` lets the report leave with the page; no cookie goes with it,
  // and a failure is of no concern to the visitor.
  void fetch(VITALS_PATH, {
    method: "POST",
    keepalive: true,
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      value,
      page: pageOf(metric),
      device: window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
    }),
  }).catch(() => {});
};

/** Notes when each kind of page appears; the click that led there came before. */
function PageHistory() {
  const pathname = usePathname();
  useEffect(() => {
    const page = pageCategory(pathname);
    if (page !== visited[visited.length - 1].page) {
      visited.push({ since: performance.now(), page });
    }
  }, [pathname]);
  return null;
}

export function WebVitals() {
  useReportWebVitals(reportWebVitals);
  // On detail pages the address is only known in the browser.
  return (
    <Suspense fallback={null}>
      <PageHistory />
    </Suspense>
  );
}
