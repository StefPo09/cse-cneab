"use client";

import { useEffect, useState } from "react";

import { getHealth, type HealthResponse } from "@/lib/api";

export function HealthStatus() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getHealth().then((result) => {
      setHealth(result);
      setLoaded(true);
    });
  }, []);

  return (
    <div className={`mx-auto mt-8 inline-flex rounded-full border px-4 py-2 text-sm ${
      !loaded
        ? "border-brand-gold/30 bg-brand-gold-soft text-brand-navy"
        : health
          ? "border-brand-emerald/30 bg-brand-emerald-soft text-brand-emerald"
          : "border-alert-red/30 bg-alert-red-bg text-alert-red"
    }`}>
      Backend: {!loaded ? "se verifică..." : health ? `${health.status} · ${health.database}` : "offline"}
    </div>
  );
}
