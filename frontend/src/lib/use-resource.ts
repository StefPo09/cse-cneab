"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { pollDelay } from "@/lib/polling";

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
 * Requests for the same data never overlap: `refresh` during a request runs one
 * more after it. With `intervalMs` the data is also polled, counting from the
 * end of the previous request, less often while requests fail and not at all
 * while the tab is hidden.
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
  const flight = useRef<{
    load: () => Promise<T | null>;
    request: number;
    done: Promise<void>;
  } | null>(null);
  // The one refresh waiting for the request in flight.
  const queued = useRef<Promise<void> | null>(null);
  // Goes up when the data is no longer shown, which drops the waiting refresh.
  const generation = useRef(0);
  const failures = useRef(0);
  const scheduleNext = useRef<(() => void) | null>(null);

  const start = useCallback(() => {
    const request = ++latest.current;
    setState((current) => {
      if (current.load !== load) return { load, data: null, error: null };
      // Retrying a failed first load shows the loading state again.
      return current.data === null ? { load, data: null, error: null } : current;
    });
    const done = (async () => {
      let data: T | null = null;
      let error: Error | null = null;
      try {
        data = await load();
        if (data === null) error = new Error("Nu am putut încărca datele.");
      } catch (loadError) {
        error = loadError instanceof Error ? loadError : new Error("Eroare necunoscută.");
      }
      if (flight.current?.request === request) flight.current = null;
      if (request === latest.current) {
        failures.current = error ? failures.current + 1 : 0;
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
      }
      scheduleNext.current?.();
    })();
    flight.current = { load, request, done };
    return done;
  }, [load]);

  const refresh = useCallback((): Promise<void> => {
    const running = flight.current;
    if (running?.load !== load) return start();
    if (!queued.current) {
      const shown = generation.current;
      queued.current = running.done.then(() => {
        if (shown !== generation.current) return;
        queued.current = null;
        return start();
      });
    }
    return queued.current;
  }, [load, start]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    failures.current = 0;
    queueMicrotask(() => {
      if (!active) return;
      const { data } = initial;
      // Server data counts once: the same data shown again (after being
      // hidden, or from the router cache) may be old, so it is refreshed.
      if (initial.load === load && typeof data === "object" && data && !shownData.has(data)) {
        shownData.add(data);
        scheduleNext.current?.();
        return;
      }
      void refresh();
    });
    const schedule = () => {
      window.clearTimeout(timer);
      if (!intervalMs || document.hidden) return;
      timer = window.setTimeout(() => {
        // A request still on its way schedules the next one when it ends.
        if (flight.current?.load !== load) void refresh();
      }, pollDelay(intervalMs, failures.current));
    };
    const onVisibilityChange = () => {
      if (document.hidden) window.clearTimeout(timer);
      else void refresh();
    };
    if (intervalMs) {
      scheduleNext.current = schedule;
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    return () => {
      active = false;
      latest.current += 1;
      generation.current += 1;
      queued.current = null;
      scheduleNext.current = null;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refresh, intervalMs, initial, load]);

  const setData = useCallback((update: (current: T) => T) => {
    // A request already on its way would bring back the old value.
    latest.current += 1;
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
