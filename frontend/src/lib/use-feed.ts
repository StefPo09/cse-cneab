"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Page } from "@/lib/api";

export type FeedLoader<P> = (cursor: string | null) => Promise<P | null>;

export type Feed<T, P> = {
  /** Everything loaded so far; `null` until the first page arrives. */
  items: T[] | null;
  /** The first page, for what a feed sends besides its items. */
  first: P | null;
  status: "loading" | "ready" | "error";
  /** The items shown still answer the previous query. */
  stale: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  moreFailed: boolean;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
};

type Loaded<T, P> = {
  load: FeedLoader<P>;
  first: P;
  items: T[];
  cursor: string | null;
};

type More = "idle" | "loading" | "failed";

const shownPages = new WeakSet<object>();

/**
 * A list loaded page by page. `load` must be stable (module level or
 * `useCallback`); a new function means a new query, and the previous items are
 * kept until its first page arrives.
 * Like `useResource`, it loads again when shown after being hidden, and
 * `initialPage`, rendered by the server, replaces the first request only.
 */
export function useFeed<P extends Page<{ id: number }>>(
  load: FeedLoader<P>,
  initialPage: P | null = null,
): Feed<P["items"][number], P> {
  type T = P["items"][number];
  const [loaded, setLoaded] = useState<Loaded<T, P> | null>(
    initialPage && {
      load,
      first: initialPage,
      items: initialPage.items,
      cursor: initialPage.next_cursor,
    },
  );
  const [initial] = useState({ load, page: initialPage });
  const [failed, setFailed] = useState<FeedLoader<P> | null>(null);
  const [more, setMore] = useState<More>("idle");
  // Only answers to the newest query are applied.
  const latest = useRef(0);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    busy.current = false;
    setMore("idle");
    setFailed(null);
    const page = await load(null).catch(() => null);
    if (request !== latest.current) return;
    if (!page) {
      // A function as state would be taken for an updater.
      setFailed(() => load);
      return;
    }
    setLoaded({ load, first: page, items: page.items, cursor: page.next_cursor });
  }, [load]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const { page } = initial;
      // The same page shown again may be old, so it is refreshed.
      if (initial.load === load && page && !shownPages.has(page)) {
        shownPages.add(page);
        return;
      }
      void refresh();
    });
    return () => {
      active = false;
      latest.current += 1;
      busy.current = false;
    };
  }, [refresh, initial, load]);

  const current = loaded?.load === load;
  const cursor = current ? loaded.cursor : null;

  const loadMore = useCallback(async () => {
    if (busy.current || !cursor) return;
    busy.current = true;
    const request = latest.current;
    setMore("loading");
    const page = await load(cursor).catch(() => null);
    if (request !== latest.current) return;
    busy.current = false;
    if (!page) {
      setMore("failed");
      return;
    }
    setMore("idle");
    setLoaded((previous) => {
      if (previous?.load !== load) return previous;
      const known = new Set(previous.items.map((item) => item.id));
      return {
        ...previous,
        items: [...previous.items, ...page.items.filter((item) => !known.has(item.id))],
        cursor: page.next_cursor,
      };
    });
  }, [load, cursor]);

  const error = failed === load && !current;
  return {
    items: loaded?.items ?? null,
    first: loaded?.first ?? null,
    status: error ? "error" : loaded ? "ready" : "loading",
    stale: loaded !== null && !current,
    hasMore: Boolean(cursor),
    loadingMore: more === "loading",
    moreFailed: more === "failed",
    loadMore,
    refresh,
  };
}
