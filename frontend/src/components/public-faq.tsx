"use client";

import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";

import { LoadError } from "@/components/load-error";
import { FaqSkeletons } from "@/components/skeleton";
import { FAQ_CATEGORIES, getPublicFaqs, type Faq, type FaqCategory } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { normalizeSearchText } from "@/lib/search";
import { useResource } from "@/lib/use-resource";

const categoryKeys = Object.keys(FAQ_CATEGORIES) as FaqCategory[];

export function PublicFaq({ initialFaqs = null }: { initialFaqs?: Faq[] | null }) {
  const { data: faqs, status, refresh } = useResource(getPublicFaqs, undefined, initialFaqs);
  const [category, setCategory] = useState<FaqCategory | "all">("all");
  const [search, setSearch] = useState("");

  if (!faqs) {
    return status === "error" ? (
      <LoadError
        message="Întrebările nu au putut fi încărcate. Încearcă din nou puțin mai târziu."
        onRetry={refresh}
      />
    ) : (
      <FaqSkeletons label="Se încarcă întrebările..." />
    );
  }

  if (faqs.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-sm text-text-secondary">
        Momentan nu sunt întrebări publicate.
      </p>
    );
  }

  const usedCategories = categoryKeys.filter((key) => faqs.some((faq) => faq.category === key));
  const query = normalizeSearchText(search.trim());
  const matches = faqs.filter(
    (faq) =>
      (category === "all" || faq.category === category) &&
      (normalizeSearchText(faq.question).includes(query) ||
        normalizeSearchText(faq.answer).includes(query)),
  );

  return (
    <div className="motion-fade">
      <label className="mb-5 grid gap-2 text-sm font-semibold text-brand-navy">
        Caută în întrebări și răspunsuri
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="De exemplu: evenimente"
          className="w-full border border-border-subtle bg-bg-surface px-4 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
        />
      </label>
      <div
        role="group"
        aria-label="Filtrează întrebările după categorie"
        className="flex flex-wrap gap-2"
      >
        {(["all", ...usedCategories] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={category === key}
            onClick={() => setCategory(key)}
            className={`min-h-11 border px-4 py-2 text-sm font-medium transition ${
              category === key
                ? "border-brand-emerald bg-brand-emerald text-white"
                : "border-border-subtle bg-bg-surface text-brand-navy hover:border-brand-emerald"
            }`}
          >
            {key === "all" ? "Toate" : FAQ_CATEGORIES[key]}
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">
        {matches.length === 1 ? "O întrebare afișată" : `Întrebări afișate: ${matches.length}`}
      </p>

      {matches.length === 0 ? (
        <div className="mt-8 border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-sm text-text-secondary">
          <p>Nu am găsit nicio întrebare potrivită.</p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setCategory("all");
            }}
            className="mt-3 border border-brand-navy px-4 py-2 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
          >
            Șterge căutarea
          </button>
        </div>
      ) : (
        usedCategories.map((key) => {
          const entries = matches.filter((faq) => faq.category === key);
          if (entries.length === 0) return null;
          return (
            <section key={key} aria-labelledby={`faq-category-${key}`} className="mt-10">
              <h2
                id={`faq-category-${key}`}
                className="font-serif text-2xl font-bold text-brand-navy"
              >
                {FAQ_CATEGORIES[key]}
              </h2>
              <div className="mt-4 grid gap-3">
                {entries.map((faq) => (
                  <FaqEntry key={faq.id} faq={faq} />
                ))}
              </div>
            </section>
          );
        })
      )}

      <p className="mt-10 text-sm text-text-secondary">
        Vezi și{" "}
        <Link href="/documente" className="font-semibold text-brand-emerald underline">
          documentele publicate
        </Link>
        .
      </p>
    </div>
  );
}

// Memoised: each keystroke in the search would render every answer again.
const FaqEntry = memo(function FaqEntry({ faq }: { faq: Faq }) {
  const [open, setOpen] = useState(false);
  const panel = `faq-answer-${faq.id}`;
  const button = useRef<HTMLButtonElement>(null);

  // Search results link to one question, which only exists once the list arrived.
  useEffect(() => {
    if (window.location.hash !== `#faq-${faq.id}`) return;
    queueMicrotask(() => setOpen(true));
    button.current?.scrollIntoView({ block: "center" });
    button.current?.focus({ preventScroll: true });
  }, [faq.id]);

  return (
    <div id={`faq-${faq.id}`} className="border border-border-subtle bg-bg-surface">
      <h3>
        <button
          ref={button}
          type="button"
          id={`${panel}-button`}
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((current) => !current)}
          className="flex min-h-11 w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-brand-navy"
        >
          <span className="min-w-0 break-words">{faq.question}</span>
          <span aria-hidden="true" className="text-xl text-brand-emerald">
            {open ? "−" : "+"}
          </span>
        </button>
      </h3>
      <div
        id={panel}
        role="region"
        aria-labelledby={`${panel}-button`}
        hidden={!open}
        className="border-t border-border-subtle px-5 py-4"
      >
        <p className="whitespace-pre-line break-words text-[15px] leading-7 text-text-secondary">
          {faq.answer}
        </p>
        <p className="mt-3 text-xs text-text-secondary">
          Actualizat la {formatDate(faq.updated_at)}
        </p>
      </div>
    </div>
  );
});
