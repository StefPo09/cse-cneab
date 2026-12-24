"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

import { getActiveTeamMembers, type TeamMember } from "@/lib/api";

export function TeamGrid() {
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let isMounted = true;

    getActiveTeamMembers().then((result) => {
      if (isMounted) {
        setMembers(result);
        setLoaded(true);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  if (!loaded) {
    return <p className="text-center text-sm text-text-secondary">Se încarcă echipa...</p>;
  }

  if (members === null) {
    return (
      <p className="text-center text-sm text-text-secondary">
        Echipa nu este disponibilă momentan.
      </p>
    );
  }

  if (members.length === 0) {
    return (
      <p className="text-center text-sm text-text-secondary">
        Membrii Biroului Executiv vor fi prezentați aici în curând.
      </p>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {members.map((member) => (
        <article
          key={member.id}
          className="border border-border-subtle bg-bg-surface text-center transition-shadow hover:shadow-lg"
        >
          <div className="relative aspect-[4/5] overflow-hidden border-b border-border-subtle bg-bg-page">
            {member.photo_url ? (
              <Image
                src={member.photo_url}
                alt={`Fotografie portret: ${member.name}`}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                unoptimized
                className="object-cover"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-text-secondary">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 48 48"
                  fill="none"
                  className="size-12 text-brand-navy/40"
                >
                  <circle cx="24" cy="16" r="8" fill="currentColor" />
                  <path
                    d="M8 42c0-8.837 7.163-16 16-16s16 7.163 16 16"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="4"
                  />
                </svg>
                <span className="text-xs font-medium uppercase tracking-wider">
                  Fotografie în curând
                </span>
              </div>
            )}
          </div>
          <div className="px-4 py-5">
            <h3 className="font-serif text-xl font-semibold text-brand-navy">
              {member.name}
            </h3>
            <p className="mt-1 text-sm text-text-secondary">{member.position}</p>
            {member.bio && (
              <p className="mt-3 line-clamp-3 text-sm leading-6 text-text-secondary">
                {member.bio}
              </p>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
