import type { Feed } from "@/lib/use-feed";

/** Asks for the next page of a feed; nothing once the last one is shown. */
export function LoadMore<T, P>({ feed, label }: { feed: Feed<T, P>; label: string }) {
  if (!feed.hasMore) return null;
  return (
    <div className="mt-8 grid justify-items-center gap-3">
      {feed.moreFailed && (
        <p role="alert" className="text-sm text-text-secondary">
          Nu am putut încărca mai multe. Încearcă din nou.
        </p>
      )}
      <button
        type="button"
        onClick={feed.loadMore}
        disabled={feed.loadingMore}
        className="border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white disabled:cursor-wait disabled:opacity-60"
      >
        {feed.loadingMore ? "Se încarcă..." : label}
      </button>
    </div>
  );
}
