"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Resource<T> = {
  data: T | null;
  status: "loading" | "ready" | "error";
  /** Set when the last request failed, also while older data is still shown. */
  error: Error | null;
  refresh: () => Promise<void>;
  setData: (update: (current: T) => T) => void;
};

const shownData = new WeakSet<object>();

/** For API answers: plain JSON, with the keys always in the same order. */
function isSame(previous: unknown, next: unknown): boolean {
  return previous !== null && JSON.stringify(previous) === JSON.stringify(next);
}

type State<T> = {
  load: () => Promise<T | null>;
  data: T | null;
  error: Error | null;
};

/**
 * Loads data when the component is shown and again when it is shown after
 * being hidden. `load` must be stable (module level or `useCallback`); a new
 * function means different data. A `null` result counts as a failure.
 *
 * `initialData` is what the server already rendered; it replaces the first
 * request only.
 */
export function useResource<T>(
  load: () => Promise<T | null>,
  intervalMs?: number,
  initialData: T | null = null,
): Resource<T> {
  const [state, setState] = useState<State<T>>({ load, data: initialData, error: null });
  const [initial] = useState({ load, data: initialData });
  // Only the answer to the newest request is applied.
  const latest = useRef(0);
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    pending.current = true;
    setState((current) => {
      if (current.load !== load) return { load, data: null, error: null };
      // Retrying a failed first load shows the loading state again.
      return current.data === null ? { load, data: null, error: null } : current;
    });
    let data: T | null = null;
    let error: Error | null = null;
    try {
      data = await load();
      if (data === null) error = new Error("Nu am putut încărca datele.");
    } catch (loadError) {
      error = loadError instanceof Error ? loadError : new Error("Eroare necunoscută.");
    }
    if (request !== latest.current) return;
    pending.current = false;
    setState((current) => {
      // The same answer keeps the same object, so a poll that found nothing
      // new renders nothing.
      if (!error && !current.error && current.load === load && isSame(current.data, data)) {
        return current;
      }
      return {
        load,
        data: error ? (current.load === load ? current.data : null) : data,
        error,
      };
    });
  }, [load]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const { data } = initial;
      // Server data counts once: the same data shown again (after being
      // hidden, or from the router cache) may be old, so it is refreshed.
      if (initial.load === load && typeof data === "object" && data && !shownData.has(data)) {
        shownData.add(data);
        return;
      }
      void refresh();
    });
    const interval = intervalMs
      ? window.setInterval(() => {
          if (!pending.current) void refresh();
        }, intervalMs)
      : undefined;
    return () => {
      active = false;
      latest.current += 1;
      pending.current = false;
      window.clearInterval(interval);
    };
  }, [refresh, intervalMs, initial, load]);

  const setData = useCallback((update: (current: T) => T) => {
    // A request already on its way would bring back the old value.
    latest.current += 1;
    pending.current = false;
    setState((current) =>
      current.data === null ? current : { ...current, data: update(current.data) },
    );
  }, []);

  const data = state.load === load ? state.data : null;
  const error = state.load === load ? state.error : null;
  return {
    data,
    status: data !== null ? "ready" : error ? "error" : "loading",
    error,
    refresh,
    setData,
  };
}
