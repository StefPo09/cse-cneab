"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState, type FormEvent } from "react";

import {
  searchSite,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
  type SearchItem,
  type SearchType,
} from "@/lib/api";
import { highlightParts } from "@/lib/search";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { DocumentCardSkeletons } from "@/components/skeleton";

const GROUP_LABELS: Record<SearchType, string> = {
  news: "Noutăți",
  impact: "Rezultate",
  event: "Evenimente",
  document: "Documente",
  member: "Biroul executiv",
  faq: "Întrebări frecvente",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function cleanQuery(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function SiteSearch() {
  const router = useRouter();
  const urlQuery = useSearchParams().get("q") ?? "";
  const [input, setInput] = useState(urlQuery);
  const [shownQuery, setShownQuery] = useState(urlQuery);
  const field = useRef<HTMLInputElement>(null);
  // Back, forward and shared links change the URL; the field follows it.
  if (shownQuery !== urlQuery) {
    setShownQuery(urlQuery);
    setInput(urlQuery);
  }
  const query = cleanQuery(urlQuery);

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = cleanQuery(input);
    router.push(next ? `/cautare?q=${encodeURIComponent(next)}` : "/cautare", {
      scroll: false,
    });
  }

  function clear() {
    setInput("");
    router.push("/cautare", { scroll: false });
    field.current?.focus();
  }

  return (
    <div>
      <form role="search" onSubmit={submit} className="mb-8">
        <label htmlFor="site-search" className="mb-2 block text-sm font-semibold text-brand-navy">
          Caută pe site
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            ref={field}
            id="site-search"
            type="search"
            name="q"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={SEARCH_MAX_LENGTH}
            autoComplete="off"
            placeholder="Noutăți, evenimente, documente, membri"
            className="min-w-0 flex-1 basis-60 border border-border-subtle bg-bg-surface px-4 py-3 outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
          />
          <button
            type="submit"
            className="bg-brand-navy px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-emerald"
          >
            Caută
          </button>
          {(input || urlQuery) && (
            <button
              type="button"
              onClick={clear}
              className="border border-brand-navy px-4 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
            >
              Șterge
            </button>
          )}
        </div>
      </form>

      {query.length < SEARCH_MIN_LENGTH || query.length > SEARCH_MAX_LENGTH ? (
        <p role="status" className="text-sm text-text-secondary">
          Scrie între {SEARCH_MIN_LENGTH} și {SEARCH_MAX_LENGTH} de caractere. Poți căuta și fără
          diacritice.
        </p>
      ) : (
        <Results key={query} query={query} />
      )}
    </div>
  );
}

function Results({ query }: { query: string }) {
  const load = useCallback(() => searchSite(query), [query]);
  const { data, status, refresh } = useResource(load);

  if (!data) {
    return status === "error" ? (
      <LoadError
        message="Căutarea nu este disponibilă momentan. Te rugăm să încerci din nou."
        onRetry={refresh}
      />
    ) : (
      <DocumentCardSkeletons label="Se caută..." />
    );
  }

  const total = data.groups.reduce((sum, group) => sum + group.total, 0);
  if (total === 0) {
    return (
      <p
        role="status"
        className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary"
      >
        Nu am găsit nimic pentru „{query}”. Încearcă mai puține cuvinte sau alt termen.
      </p>
    );
  }

  return (
    <div className="motion-fade space-y-10">
      <p role="status" className="text-sm text-text-secondary">
        {total === 1 ? "1 rezultat" : `${total} rezultate`} pentru „{query}”
      </p>
      {data.groups.map((group) => (
        <section key={group.type} aria-labelledby={`search-${group.type}`}>
          <h2
            id={`search-${group.type}`}
            className="mb-4 font-serif text-2xl font-bold text-brand-navy"
          >
            {GROUP_LABELS[group.type]}
          </h2>
          <ul className="grid gap-4">
            {group.items.map((item) => (
              <li key={item.id}>
                <Result item={item} type={group.type} query={query} />
              </li>
            ))}
          </ul>
          {group.total > group.items.length && (
            <p className="mt-3 text-sm text-text-secondary">
              Se afișează primele {group.items.length} din {group.total}. Adaugă un cuvânt pentru a
              restrânge căutarea.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

function Highlighted({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map((part, index) =>
    part.match ? (
      <mark key={index} className="bg-brand-gold-soft text-inherit">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

function Result({ item, type, query }: { item: SearchItem; type: SearchType; query: string }) {
  const details = [
    item.category,
    item.date ? formatDate(item.date) : null,
  ].filter(Boolean);

  return (
    <article className="brand-card brand-card-link bg-bg-surface">
      <Link href={item.href} className="block p-5">
        {details.length > 0 && (
          <p className="text-xs font-medium text-brand-emerald">{details.join(" · ")}</p>
        )}
        <h3 className="mt-1 font-serif text-xl font-semibold leading-snug text-brand-navy">
          <Highlighted text={item.title} query={query} />
        </h3>
        {item.excerpt && (
          <p className="mt-2 text-sm leading-6 text-text-secondary [overflow-wrap:anywhere]">
            <Highlighted text={item.excerpt} query={query} />
          </p>
        )}
        <span className="sr-only">Tip: {GROUP_LABELS[type]}</span>
      </Link>
    </article>
  );
}
