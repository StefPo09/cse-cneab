"use client";

import { useEffect, useState } from "react";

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
      {members.map((member, index) => (
        <article
          key={member.id}
          className="border border-border-subtle bg-bg-surface text-center transition-shadow hover:shadow-lg"
        >
          <div
            className={`flex aspect-[4/3] items-center justify-center text-5xl font-semibold text-white ${
              ["bg-brand-navy", "bg-brand-emerald", "bg-brand-gold", "bg-text-secondary"][
                index % 4
              ]
            }`}
            aria-hidden="true"
          >
            {member.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toLocaleUpperCase("ro-RO")}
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
