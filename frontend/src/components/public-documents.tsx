"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

import { getPublicDocuments, type AdminDocument } from "@/lib/api";
import { isMediaUrl } from "@/lib/media";
import { normalizeSearchText } from "@/lib/search";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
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

export function PublicDocuments() {
  const { data: documents, status, refresh } = useResource(getPublicDocuments);
  const [category, setCategory] = useState("Toate");
  const [search, setSearch] = useState("");
  const [previewId, setPreviewId] = useState<number | null>(null);

  const loaded = documents !== null;

  // Search results link to one card, which only exists once the list arrived.
  useEffect(() => {
    if (!loaded || !window.location.hash.startsWith("#document-")) return;
    const card = document.getElementById(window.location.hash.slice(1));
    card?.scrollIntoView({ block: "center" });
    card?.focus({ preventScroll: true });
  }, [loaded]);

  const categories = useMemo(
    () =>
      documents
        ? ["Toate", ...new Set(documents.map((document) => document.category))]
        : ["Toate"],
    [documents],
  );
  const normalizedSearch = normalizeSearchText(search.trim());
  const visibleDocuments =
    documents?.filter(
      (document) => {
        const matchesCategory =
          category === "Toate" || document.category === category;
        const searchText = [
          document.title,
          document.description,
          document.file_name,
          document.category,
        ]
          .filter(Boolean)
          .join(" ");
        return (
          matchesCategory &&
          normalizeSearchText(searchText).includes(normalizedSearch)
        );
      },
    ) ?? [];

  return (
    <div>
      {!documents ? (
        status === "error" ? (
          <LoadError
            message="Documentele nu au putut fi încărcate. Încearcă din nou puțin mai târziu."
            onRetry={refresh}
          />
        ) : (
          <DocumentCardSkeletons label="Se încarcă documentele..." />
        )
      ) : documents.length === 0 ? (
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
                key={item}
                type="button"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
                className={`border px-4 py-2 text-sm font-medium transition ${
                  category === item
                    ? "border-brand-emerald bg-brand-emerald text-white"
                    : "border-border-subtle bg-bg-surface text-brand-navy hover:border-brand-emerald"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          {visibleDocuments.length === 0 ? (
            <p className="text-sm text-text-secondary">
              Nu am găsit documente care să corespundă căutării și categoriei.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleDocuments.map((document) => (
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
                        <Image
                          src={document.file_url}
                          alt={`Previzualizare: ${document.title}`}
                          fill
                          sizes="(max-width: 768px) 100vw, 50vw"
                          unoptimized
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
        </div>
      )}
    </div>
  );
}
