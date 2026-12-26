"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

import { getActiveTeamMembers, type TeamMember } from "@/lib/api";
import { PortraitPlaceholder } from "@/components/portrait-placeholder";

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
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
      {members.map((member) => (
        <Link
          key={member.id}
          href={`/echipa/${member.id}`}
          aria-label={`Vezi profilul lui ${member.name}`}
          className="brand-card brand-card-gold bg-bg-surface text-center transition-shadow hover:shadow-lg"
        >
          <div className="relative aspect-[4/5] overflow-hidden border-b border-brand-gold/30 bg-brand-navy-soft">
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
              <PortraitPlaceholder />
            )}
          </div>
          <div className="px-4 py-5">
            <h3 className="font-serif text-xl font-semibold text-brand-navy">
              {member.name}
            </h3>
            <p className="mx-auto mt-2 w-fit rounded-full bg-brand-emerald-soft px-3 py-1 text-sm font-medium text-brand-emerald">
              {member.position}
            </p>
            <span className="mt-3 inline-block text-xs font-semibold text-brand-emerald">
              Vezi profilul →
            </span>
            {member.bio && (
              <p className="mt-3 line-clamp-3 text-sm leading-6 text-text-secondary">
                {member.bio}
              </p>
            )}
            {member.responsibilities?.[0] && (
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-text-secondary">
                Responsabilitate: {member.responsibilities[0]}
              </p>
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
