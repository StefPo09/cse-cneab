"use client";

import { useReportWebVitals } from "next/web-vitals";

import { pageCategory, VITALS_PATH } from "@/lib/vitals";

// The page that was loaded: these metrics describe the load, even if they are
// reported after the visitor has moved on inside the site.
const landingPage =
  typeof window === "undefined" ? "other" : pageCategory(window.location.pathname);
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
      page: landingPage,
      device: window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
    }),
  }).catch(() => {});
};

export function WebVitals() {
  useReportWebVitals(reportWebVitals);
  return null;
}
