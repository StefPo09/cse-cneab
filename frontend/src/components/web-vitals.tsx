"use client";

import { useReportWebVitals } from "next/web-vitals";

const reportWebVitals: Parameters<typeof useReportWebVitals>[0] = (metric) => {
  if (process.env.NODE_ENV !== "development") {
    return;
  }

  const value =
    metric.name === "CLS"
      ? metric.value.toFixed(3)
      : `${Math.round(metric.value)} ms`;
  console.info(`[web-vitals] ${metric.name}: ${value} (${metric.rating})`);
};

export function WebVitals() {
  useReportWebVitals(reportWebVitals);
  return null;
}
