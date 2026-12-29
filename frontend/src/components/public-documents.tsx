"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ContentImage } from "@/components/content-image";
import { getDocumentsPage, type AdminDocument, type DocumentPage } from "@/lib/api";
import { isMediaUrl } from "@/lib/media";
import { formatDate } from "@/lib/dates";
import { useDebounced } from "@/lib/use-debounced";
import { useFeed } from "@/lib/use-feed";
import { LoadError } from "@/components/load-error";
import { LoadMore } from "@/components/load-more";
import { DocumentCardSkeletons } from "@/components/skeleton";

function safeFileUrl(value: string) {
  if (isMediaUrl(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function previewType(document: AdminDocument): "image" | "pdf" | null {
  if (!safeFileUrl(document.file_url)) {
    return null;
  }
  // The base is only needed to parse the relative path of an uploaded file.
  const path = `${document.file_name ?? ""} ${new URL(document.file_url, "https://x.invalid").pathname}`
    .toLowerCase();
  if (/\.(png|jpe?g|gif|webp|avif)(?:$|[?#])/.test(path)) {
    return "image";
  }
  return /\.pdf(?:$|[?#])/.test(path) ? "pdf" : null;
}

export function PublicDocuments({ initialPage }: { initialPage: DocumentPage | null }) {
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [previewId, setPreviewId] = useState<number | null>(null);
  const query = useDebounced(search.trim());
  const load = useCallback(
    (cursor: string | null) => getDocumentsPage(query, category, cursor),
    [query, category],
  );
  const feed = useFeed(load, initialPage);
  const { items: documents, status, refresh } = feed;
  const categories = [null, ...(feed.first?.categories ?? [])];
  const filtered = Boolean(query || search || category);
  const { hasMore, loadingMore, moreFailed, loadMore } = feed;
  const linkedCardShown = useRef(false);

  // Search results link to one card, which may be on a later page.
  useEffect(() => {
    if (linkedCardShown.current || !documents || filtered) return;
    if (!window.location.hash.startsWith("#document-")) return;
    const card = document.getElementById(window.location.hash.slice(1));
    if (card) {
      linkedCardShown.current = true;
      card.scrollIntoView({ block: "center" });
      card.focus({ preventScroll: true });
    } else if (hasMore && !loadingMore && !moreFailed) {
      void loadMore();
    }
  }, [documents, filtered, hasMore, loadingMore, moreFailed, loadMore]);

  return (
    <div>
      {!documents && !filtered ? (
        status === "error" ? (
          <LoadError
            message="Documentele nu au putut fi încărcate. Încearcă din nou puțin mai târziu."
            onRetry={refresh}
          />
        ) : (
          <DocumentCardSkeletons label="Se încarcă documentele..." />
        )
      ) : documents?.length === 0 && !filtered && !feed.stale ? (
        <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-sm text-text-secondary">
          Momentan nu sunt documente publicate.
        </p>
      ) : (
        <div className="motion-fade">
          <label className="mb-5 grid gap-2 text-sm font-semibold text-brand-navy">
            Caută documente
            <input
              type="search"
              value={search}
              maxLength={100}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Titlu, categorie sau nume de fișier"
              className="w-full border border-border-subtle bg-bg-surface px-4 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15 sm:max-w-xl"
            />
          </label>
          <div
            role="group"
            aria-label="Filtrează documentele după categorie"
            className="mb-6 flex flex-wrap gap-2"
          >
            {categories.map((item) => (
              <button
                key={item ?? ""}
                type="button"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
                className={`border px-4 py-2 text-sm font-medium transition ${
                  category === item
                    ? "border-brand-emerald bg-brand-emerald text-white"
                    : "border-border-subtle bg-bg-surface text-brand-navy hover:border-brand-emerald"
                }`}
              >
                {item ?? "Toate"}
              </button>
            ))}
          </div>
          {status === "error" ? (
            <LoadError
              message="Documentele nu au putut fi încărcate. Încearcă din nou puțin mai târziu."
              onRetry={refresh}
            />
          ) : !documents ? (
            <DocumentCardSkeletons label="Se încarcă documentele..." />
          ) : documents.length === 0 ? (
            <p role="status" className="text-sm text-text-secondary">
              {feed.stale
                ? "Se caută..."
                : "Nu am găsit documente care să corespundă căutării și categoriei."}
            </p>
          ) : (
            <div aria-busy={feed.stale} className="grid gap-4 md:grid-cols-2">
              {documents.map((document) => (
                <article
                  key={document.id}
                  id={`document-${document.id}`}
                  tabIndex={-1}
                  className="brand-card brand-card-gold flex flex-col bg-bg-surface p-5"
                >
                  <p className="w-fit rounded-full bg-brand-gold-soft px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-brand-navy">
                    {document.category}
                  </p>
                  <h2 className="mt-2 font-serif text-xl font-bold text-brand-navy">
                    {document.title}
                  </h2>
                  {document.description && (
                    <p className="mt-2 flex-1 text-sm leading-6 text-text-secondary">
                      {document.description}
                    </p>
                  )}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
                    <p className="text-xs text-text-secondary">
                      {document.file_name || "Document"} ·{" "}
                      {formatDate(document.published_at)}
                    </p>
                    {safeFileUrl(document.file_url) && (
                      <a
                        href={document.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-brand-emerald hover:text-brand-navy"
                      >
                        Deschide documentul <span aria-hidden="true">↗</span>
                      </a>
                    )}
                  </div>
                  <div className="mt-3">
                    {previewType(document) ? (
                      <button
                        type="button"
                        aria-expanded={previewId === document.id}
                        aria-controls={`document-preview-${document.id}`}
                        onClick={() =>
                          setPreviewId((current) =>
                            current === document.id ? null : document.id,
                          )
                        }
                        className="text-sm font-semibold text-brand-navy underline underline-offset-2 hover:text-brand-emerald"
                      >
                        {previewId === document.id
                          ? "Închide previzualizarea"
                          : "Previzualizează"}
                      </button>
                    ) : (
                      <p className="text-xs text-text-secondary">
                        Previzualizarea nu este disponibilă pentru acest tip de
                        fișier.
                      </p>
                    )}
                  </div>
                  {previewId === document.id &&
                    previewType(document) === "image" && (
                      <div
                        id={`document-preview-${document.id}`}
                        className="relative mt-4 aspect-video overflow-hidden bg-bg-page"
                      >
                        <ContentImage
                          src={document.file_url}
                          alt={`Previzualizare: ${document.title}`}
                          fill
                          sizes="(max-width: 768px) 100vw, 50vw"
                          className="object-contain"
                        />
                      </div>
                    )}
                  {previewId === document.id &&
                    previewType(document) === "pdf" && (
                      <iframe
                        id={`document-preview-${document.id}`}
                        src={document.file_url}
                        title={`Previzualizare PDF: ${document.title}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        sandbox="allow-scripts"
                        className="mt-4 h-[28rem] w-full border border-border-subtle bg-bg-page"
                      />
                    )}
                </article>
              ))}
            </div>
          )}
          {status !== "error" && (
            <LoadMore feed={feed} label="Încarcă mai multe documente" />
          )}
        </div>
      )}
    </div>
  );
}
