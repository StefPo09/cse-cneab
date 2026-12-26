"use client";

import { useEffect, useMemo, useState } from "react";

import { getPublicDocuments, type AdminDocument } from "@/lib/api";

function safeFileUrl(value: string) {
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

export function PublicDocuments() {
  const [documents, setDocuments] = useState<AdminDocument[] | null>(null);
  const [category, setCategory] = useState("Toate");

  useEffect(() => {
    let active = true;
    getPublicDocuments().then((result) => {
      if (active) setDocuments(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(
    () =>
      documents
        ? ["Toate", ...new Set(documents.map((document) => document.category))]
        : ["Toate"],
    [documents],
  );
  const visibleDocuments =
    documents?.filter(
      (document) => category === "Toate" || document.category === category,
    ) ?? [];

  return (
    <div>
      {documents === null ? (
        <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-sm text-text-secondary">
          Documentele nu au putut fi încărcate. Încearcă din nou puțin mai târziu.
        </p>
      ) : documents.length === 0 ? (
        <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-sm text-text-secondary">
          Momentan nu sunt documente publicate.
        </p>
      ) : (
        <>
          <div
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
              Nu există documente în această categorie.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleDocuments.map((document) => (
                <article
                  key={document.id}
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
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
