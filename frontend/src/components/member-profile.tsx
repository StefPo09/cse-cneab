"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { getTeamMember, type TeamMember } from "@/lib/api";
import { PortraitPlaceholder } from "@/components/portrait-placeholder";

export function MemberProfile() {
  const { id } = useParams<{ id: string }>();
  const memberId = Number(id);
  const isValidId = Number.isSafeInteger(memberId) && memberId > 0;
  const [result, setResult] = useState<{
    memberId: number;
    member: TeamMember | null;
  } | null>(null);

  useEffect(() => {
    if (!isValidId) {
      return;
    }

    let isMounted = true;

    getTeamMember(memberId).then((result) => {
      if (isMounted) {
        setResult({ memberId, member: result });
      }
    });

    return () => {
      isMounted = false;
    };
  }, [isValidId, memberId]);

  const isLoading = isValidId && result?.memberId !== memberId;
  const member = result?.memberId === memberId ? result.member : null;

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <header className="site-header">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-3"
            aria-label="CSE CNEAB - Acasă"
          >
            <Image
              src="/cse-cneab-logo.png"
              alt="Sigla oficială CSE CNEAB"
              width={56}
              height={56}
              className="size-14 object-contain"
            />
            <span className="leading-tight">
              <span className="block font-serif text-lg font-bold text-brand-navy sm:text-xl">
                CSE CNEAB
              </span>
              <span className="mt-1 block text-[11px] text-text-secondary">
                Colegiul Național Economic · Brașov
              </span>
            </span>
          </Link>
          <Link
            href="/echipa"
            className="text-sm font-semibold text-brand-navy transition hover:text-brand-emerald"
          >
            ← Înapoi la echipă
          </Link>
        </div>
      </header>

      {isLoading ? (
        <div className="mx-auto max-w-7xl px-5 py-20 text-center text-text-secondary">
          Se încarcă profilul...
        </div>
      ) : member ? (
        <>
          <section className="brand-hero px-5 py-12 text-white md:py-16">
            <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-[280px_1fr]">
              <div className="relative mx-auto aspect-[4/5] w-full max-w-[280px] overflow-hidden border-4 border-brand-gold/60 bg-brand-navy-soft">
                {member.photo_url ? (
                  <Image
                    src={member.photo_url}
                    alt={`Fotografie portret: ${member.name}`}
                    fill
                    sizes="(max-width: 768px) 80vw, 280px"
                    unoptimized
                    className="object-cover"
                    priority
                  />
                ) : (
                  <PortraitPlaceholder />
                )}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
                  Biroul Executiv · CSE CNEAB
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
