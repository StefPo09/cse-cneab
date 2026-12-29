"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback } from "react";

import { ContentImage } from "@/components/content-image";
import { getTeamMember, type TeamMember } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { MemberProfileSkeleton } from "@/components/skeleton";
import { PortraitPlaceholder } from "@/components/portrait-placeholder";
import { ContentImage } from "@/components/content-image";
import { SearchLink } from "@/components/search-link";

export function MemberProfile({ initialMember }: { initialMember: TeamMember | null }) {
  const { id } = useParams<{ id: string }>();
  const memberId = Number(id);
  const isValidId = Number.isSafeInteger(memberId) && memberId > 0;
  const load = useCallback(
    () => (isValidId ? getTeamMember(memberId) : Promise.resolve(null)),
    [isValidId, memberId],
  );
  const { data: member, status, refresh } = useResource(load, undefined, initialMember);
  const isLoading = isValidId && status === "loading";
  const profileSections = member
    ? [
        { title: "Responsabilități", entries: member.responsibilities },
        { title: "Proiecte", entries: member.projects },
        { title: "Realizări", entries: member.achievements },
      ].filter((section) => section.entries?.length)
    : [];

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
              href="/echipa"
              className="text-sm font-semibold text-brand-navy transition hover:text-brand-emerald"
            >
              ← Înapoi la echipă
            </Link>
            <SearchLink />
          </div>
        </div>
      </header>

      {isLoading ? (
        <MemberProfileSkeleton label="Se încarcă profilul..." />
      ) : member ? (
        <>
          <section className="brand-hero px-5 py-12 text-white md:py-16">
            <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-[280px_1fr]">
              <div className="relative mx-auto aspect-[4/5] w-full max-w-[280px] overflow-hidden border-4 border-brand-gold/60 bg-brand-navy-soft">
                {member.photo_url ? (
                  <ContentImage
                    src={member.photo_url}
                    media={member.photo_media}
                    alt={member.photo_alt}
                    fallbackAlt={`Fotografie portret: ${member.name}`}
                    fill
                    sizes="(max-width: 768px) 80vw, 280px"
                    className="object-cover"
                    loading="eager"
                    fetchPriority="high"
                  />
                ) : (
                  <PortraitPlaceholder />
                )}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
                  Biroul Executiv · CȘE CNEAB
                </p>
                <h1 className="mt-3 font-serif text-4xl font-bold leading-tight sm:text-5xl">
                  {member.name}
                </h1>
                <p className="mt-4 text-lg text-white/85">{member.position}</p>
              </div>
            </div>
          </section>

          <section className="mx-auto max-w-5xl px-5 py-12 md:py-16">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-emerald">
              Despre
            </p>
            <h2 className="mt-2 font-serif text-3xl font-bold text-brand-navy">
              Biografie
            </h2>
            <div className="mt-5 max-w-3xl border-l-2 border-brand-gold pl-5 text-[15px] leading-8 text-text-secondary">
              {member.bio ? (
                <p className="whitespace-pre-line">{member.bio}</p>
              ) : (
                <p>Biografia acestui membru va fi adăugată în curând.</p>
              )}
            </div>
            {profileSections.length > 0 && (
              <div className="mt-10 grid gap-8 md:grid-cols-2">
                {profileSections.map((section) => (
                  <section key={section.title}>
                    <h2 className="font-serif text-2xl font-bold text-brand-navy">
                      {section.title}
                    </h2>
                    <ul className="mt-4 grid gap-3">
                      {section.entries?.map((entry) => (
                        <li
                          key={entry}
                          className="border-l-2 border-brand-emerald bg-bg-surface px-4 py-3 text-sm leading-6 text-text-secondary"
                        >
                          {entry}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            {(member.contact_email || member.contact_url) && (
              <section className="mt-10 border-t border-border-subtle pt-7">
                <h2 className="font-serif text-2xl font-bold text-brand-navy">
                  Contact public
                </h2>
                <p className="mt-2 text-sm text-text-secondary">
                  Datele de contact de mai jos au fost adăugate public de membru.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {member.contact_email && (
                    <a
                      href={`mailto:${member.contact_email}`}
                      className="border border-brand-emerald px-4 py-2 text-sm font-semibold text-brand-emerald hover:bg-brand-emerald hover:text-white"
                    >
                      Trimite e-mail
                    </a>
                  )}
                  {member.contact_url && (
                    <a
                      href={member.contact_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="border border-brand-navy px-4 py-2 text-sm font-semibold text-brand-navy hover:bg-brand-navy hover:text-white"
                    >
                      Link de contact <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
              </section>
            )}
            <Link
              href="/echipa"
              className="mt-8 inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
            >
              ← Înapoi la Biroul Executiv
            </Link>
          </section>
        </>
      ) : (
        <section className="mx-auto max-w-2xl px-5 py-20 text-center">
          <h1 className="font-serif text-3xl font-bold text-brand-navy">
            Profilul nu este disponibil
          </h1>
          <p className="mt-3 text-text-secondary">
            Nu am găsit acest membru sau serviciul nu este disponibil momentan.
          </p>
          {isValidId && (
            <button
              type="button"
              onClick={refresh}
              className="mr-3 mt-6 inline-flex border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
            >
              Încearcă din nou
            </button>
          )}
          <Link
            href="/echipa"
            className="mt-6 inline-flex bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
          >
            Vezi Biroul Executiv
          </Link>
        </section>
      )}
    </main>
  );
}
