"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  getLatestPosts,
  getPublishedEvents,
  type Event,
  type Post,
} from "@/lib/api";
import { PostCard } from "@/components/post-card";

type FeedState = {
  posts: Post[] | null;
  events: Event[] | null;
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function getUpcoming(events: Event[]): Event[] {
  const now = Date.now();
  return events
    .filter((event) => {
      const relevantDate = event.ends_at ?? event.starts_at;
      return new Date(relevantDate).getTime() >= now;
    })
    .sort(
      (first, second) =>
        new Date(first.starts_at).getTime() -
        new Date(second.starts_at).getTime(),
    )
    .slice(0, 3);
}

function FeedUnavailable() {
  return (
    <p className="border border-dashed border-border-subtle bg-bg-page px-5 py-6 text-sm leading-6 text-text-secondary">
      Nu am putut încărca noutățile acum. Te rugăm să revii puțin mai târziu.
    </p>
  );
}

export function CommunityFeed() {
  const [feed, setFeed] = useState<FeedState>({ posts: null, events: null });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let isMounted = true;

    Promise.all([getLatestPosts(), getPublishedEvents()]).then(
      ([posts, events]) => {
        if (isMounted) {
          setFeed({ posts, events });
          setLoaded(true);
        }
      },
    );

    return () => {
      isMounted = false;
    };
  }, []);

  const upcomingEvents = feed.events ? getUpcoming(feed.events) : [];

  return (
    <div className="scroll-reveal mx-auto max-w-7xl px-6 py-16 md:py-20 lg:px-10">
      <div className="text-center">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-emerald">
          Din comunitatea noastră
        </p>
        <h2 className="mt-2 font-serif text-3xl font-bold text-brand-navy sm:text-4xl">
          Noutăți și activități
        </h2>
        <span
          aria-hidden="true"
          className="mx-auto mt-4 block h-[3px] w-14 bg-brand-emerald"
        />
        <p className="mx-auto mt-4 max-w-xl text-[15px] leading-7 text-text-secondary">
          Urmărește ce se întâmplă și ce pregătim împreună la CNEAB.
        </p>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="news-heading">
          <div className="mb-4 border-b-2 border-brand-gold pb-3">
            <h3 id="news-heading" className="font-serif text-2xl font-semibold text-brand-navy">
              Ultimele noutăți
            </h3>
          </div>
          {!loaded ? (
            <p className="bg-bg-page px-5 py-6 text-sm text-text-secondary">
              Se încarcă noutățile...
            </p>
          ) : feed.posts === null ? (
            <FeedUnavailable />
          ) : feed.posts.length === 0 ? (
            <p className="border border-dashed border-border-subtle bg-bg-page px-5 py-6 text-sm leading-6 text-text-secondary">
              Momentan nu sunt noutăți publicate. Revino în curând!
            </p>
          ) : (
            <div className="motion-fade grid gap-4 md:grid-cols-2">
              {feed.posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  headingLevel="h4"
                />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="events-heading">
          <div className="mb-4 border-b-2 border-brand-gold pb-3">
            <h3 id="events-heading" className="font-serif text-2xl font-semibold text-brand-navy">
              Ce urmează
            </h3>
          </div>
          {!loaded ? (
            <p className="bg-bg-page px-5 py-6 text-sm text-text-secondary">
              Se încarcă activitățile...
            </p>
          ) : feed.events === null ? (
            <FeedUnavailable />
          ) : upcomingEvents.length === 0 ? (
            <p className="border border-dashed border-border-subtle bg-bg-page px-5 py-6 text-sm leading-6 text-text-secondary">
              Nu sunt activități viitoare anunțate momentan. Revenim cu vești!
            </p>
          ) : (
            <div className="motion-fade grid gap-3">
              {upcomingEvents.map((event) => (
                <article
                  key={event.id}
                  className="brand-card flex gap-4 bg-bg-surface p-5"
                >
                  <time
                    dateTime={event.starts_at}
                    className="flex min-w-16 flex-col items-center justify-center bg-brand-navy px-3 py-2 text-center text-xs font-semibold text-white"
                  >
                    <span className="font-serif text-lg leading-6">
                      {new Date(event.starts_at).getDate()}
                    </span>
                    <span className="text-brand-gold uppercase">
                      {new Intl.DateTimeFormat("ro-RO", {
                        month: "short",
                      }).format(new Date(event.starts_at))}
                    </span>
                  </time>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-brand-emerald">
                      {formatDate(event.starts_at)}
                      {event.location ? ` · ${event.location}` : ""}
                    </p>
                    <h4 className="mt-1 font-serif text-xl font-semibold leading-snug text-brand-navy">
                      <Link
                        href={`/evenimente/${event.slug}`}
                        className="transition hover:text-brand-emerald"
                      >
                        {event.title}
                      </Link>
                    </h4>
                    <p className="mt-1 line-clamp-2 text-sm leading-5 text-text-secondary">
                      {event.description}
                    </p>
                    <Link
                      href={`/evenimente/${event.slug}`}
                      className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-brand-emerald hover:text-brand-navy"
                    >
                      Detalii <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <div className="mt-8 text-center">
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/noutati"
            className="inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
          >
            Toate noutățile <span aria-hidden="true">→</span>
          </Link>
          <Link
            href="/evenimente"
            className="inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
          >
            Toate evenimentele <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
