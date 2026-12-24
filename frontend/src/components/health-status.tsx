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
    <div className="mx-auto mt-8 inline-flex rounded-full border border-zinc-200 px-4 py-2 text-sm">
      Backend: {!loaded ? "se verifică..." : health ? `${health.status} · ${health.database}` : "offline"}
    </div>
  );
}
