"use client";

import Link from "next/link";

import { ContentImage } from "@/components/content-image";
import { getActiveTeamMembers, type TeamMember } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { TeamCardSkeletons } from "@/components/skeleton";
import { PortraitPlaceholder } from "@/components/portrait-placeholder";
import { ContentImage } from "@/components/content-image";

export function TeamGrid({ initialMembers }: { initialMembers: TeamMember[] | null }) {
  const { data: members, status, refresh } = useResource(
    getActiveTeamMembers,
    undefined,
    initialMembers,
  );

  if (!members) {
    return status === "error" ? (
      <LoadError message="Echipa nu este disponibilă momentan." onRetry={refresh} />
    ) : (
      <TeamCardSkeletons label="Se încarcă echipa..." />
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
    <div className="motion-fade grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
      {members.map((member) => (
        <Link
          key={member.id}
          href={`/echipa/${member.id}`}
          aria-label={`Vezi profilul lui ${member.name}`}
          className="brand-card brand-card-gold brand-card-link bg-bg-surface text-center"
        >
          <div className="relative aspect-[4/5] overflow-hidden border-b border-brand-gold/30 bg-brand-navy-soft">
            {member.photo_url ? (
              <ContentImage
                src={member.photo_url}
                media={member.photo_media}
                alt={member.photo_alt}
                fallbackAlt={`Fotografie portret: ${member.name}`}
                fill
                sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, (max-width: 1279px) 20vw, 230px"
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
