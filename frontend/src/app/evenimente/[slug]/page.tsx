import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AddToCalendar } from "@/components/add-to-calendar";
import { EventBadges } from "@/components/event-badges";
import { EventParticipation } from "@/components/event-participation";
import { eventState, formatEventDateTime } from "@/lib/events";
import { getPublishedEventBySlug } from "@/lib/server/events";
import { absoluteSiteUrl } from "@/lib/site";
import { SearchLink } from "@/components/search-link";

type EventPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: EventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await getPublishedEventBySlug(slug);
  if (!event) {
    return { title: "Eveniment indisponibil | Consiliul Elevilor CNEAB" };
  }

  const cancelled = event.status === "cancelled";
  const summary = [
    cancelled ? "Eveniment anulat." : "",
    formatEventDateTime(event.starts_at),
    event.location ?? "",
    event.description,
  ];
  const description = summary
    .filter(Boolean)
    .join(" · ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  const title = `${cancelled ? "Anulat: " : ""}${event.title} | Evenimente Consiliul Elevilor CNEAB`;
  return {
    title,
    description,
    alternates: { canonical: `/evenimente/${slug}` },
    openGraph: {
      type: "article",
      siteName: "Consiliul Elevilor CNEAB",
      locale: "ro_RO",
      url: `/evenimente/${slug}`,
      title,
      description,
      ...(event.cover_image_url ? { images: [event.cover_image_url] } : {}),
    },
    twitter: {
      card: event.cover_image_url ? "summary_large_image" : "summary",
      title,
      description,
      ...(event.cover_image_url
        ? {
            images: [
              { url: event.cover_image_url, alt: event.cover_image_alt || event.title },
            ],
          }
        : {}),
    },
  };
}

export default async function EventPage({ params }: EventPageProps) {
  const { slug } = await params;
  const event = await getPublishedEventBySlug(slug);
  if (!event) {
    notFound();
  }
  const state = eventState(event);

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <header className="site-header">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-3"
            aria-label="CȘE CNEAB - Acasă"
          >
            <Image
              src="/cse-cneab-logo.png"
              alt="Sigla oficială CȘE CNEAB"
              width={56}
              height={56}
              className="size-14 object-contain"
            />
            <span className="leading-tight">
              <span className="block font-serif text-lg font-bold text-brand-navy sm:text-xl">
                CȘE CNEAB
              </span>
              <span className="mt-1 block text-[11px] text-text-secondary">
                Colegiul Național Economic · Brașov
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/evenimente"
              className="text-sm font-semibold text-brand-navy transition hover:text-brand-emerald"
            >
              ← Toate evenimentele
            </Link>
            <SearchLink />
          </div>
        </div>
      </header>
      <article className="mx-auto max-w-4xl px-5 py-10 md:py-16">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-emerald">
          Evenimente · CȘE CNEAB
        </p>
        <h1 className="mt-3 font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl md:text-5xl">
          {event.title}
        </h1>
        <div className="mt-4">
          <EventBadges event={event} state={state} />
        </div>
        {(state === "cancelled" || event.rescheduled) && (
          <div
            role="note"
            className={`mt-6 border-2 px-5 py-4 text-sm leading-6 ${
              state === "cancelled"
                ? "border-alert-red bg-alert-red-bg text-alert-red"
                : "border-status-warning bg-status-warning-bg text-status-warning"
            }`}
          >
            <p className="text-base font-bold">
              {state === "cancelled"
                ? "Acest eveniment a fost anulat."
                : "Acest eveniment a fost reprogramat. Verifică data de mai jos."}
            </p>
            {event.change_note && (
              <p className="mt-1 whitespace-pre-line">{event.change_note}</p>
            )}
          </div>
        )}
        <div className="mt-6 grid gap-2 border-l-2 border-brand-gold pl-4 text-sm leading-6 text-text-secondary">
          <p>
            <span className="font-semibold text-brand-navy">Începe:</span>{" "}
            <time dateTime={event.starts_at}>
              {formatEventDateTime(event.starts_at)}
            </time>
          </p>
          {event.ends_at && (
            <p>
              <span className="font-semibold text-brand-navy">Se încheie:</span>{" "}
              <time dateTime={event.ends_at}>
                {formatEventDateTime(event.ends_at)}
              </time>
            </p>
          )}
          {event.location && (
            <p>
              <span className="font-semibold text-brand-navy">Loc:</span>{" "}
              {event.location}
            </p>
          )}
          {event.audience && (
            <p>
              <span className="font-semibold text-brand-navy">Pentru cine:</span>{" "}
              {event.audience}
            </p>
          )}
        </div>
        {event.cover_image_url && (
          <div className="relative mt-8 aspect-video overflow-hidden bg-brand-navy-soft">
            <Image
              src={event.cover_image_url}
              alt={event.cover_image_alt || `Imagine pentru evenimentul ${event.title}`}
              fill
              sizes="(max-width: 896px) 100vw, 896px"
              unoptimized
              priority
              className="object-cover"
            />
          </div>
        )}
        <div className="mt-8 whitespace-pre-line text-[15px] leading-8 text-text-primary">
          {event.description}
        </div>
        <EventParticipation event={event} state={state} />
        {state !== "cancelled" && (
          <AddToCalendar
            event={event}
            pageUrl={absoluteSiteUrl(`/evenimente/${slug}`)}
          />
        )}
        <Link
          href="/evenimente"
          className="mt-10 inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
        >
          ← Înapoi la toate evenimentele
        </Link>
      </article>
      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Evenimente</p>
          <Link className="text-white/75 transition hover:text-white" href="/">
            Pagina principală
          </Link>
        </div>
      </footer>
    </main>
  );
}
