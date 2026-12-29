"use client";

import { useSyncExternalStore } from "react";

// One timer for every subscriber, so what shows the same time changes together.
const listeners = new Set<() => void>();
let timer: number | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= window.setInterval(() => listeners.forEach((notify) => notify()), 1000);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.clearInterval(timer);
    timer = undefined;
  };
}

/**
 * Something derived from the current time, checked every second. The component
 * renders again only when the result changes, so `select` must return a
 * primitive. `serverValue` is used where there is no clock yet.
 */
export function useClock<T extends string | number | boolean | null>(
  select: (now: number) => T,
  serverValue: T,
): T {
  return useSyncExternalStore(
    subscribe,
    () => select(Date.now()),
    () => serverValue,
  );
}
