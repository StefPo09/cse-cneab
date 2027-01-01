"use client";

import { ContactRow, contactLinkClass } from "@/components/contact-row";
import { LoadError } from "@/components/load-error";
import { Skeleton } from "@/components/skeleton";
import { getActiveTeamMembers, type TeamMember } from "@/lib/api";
import { normalizeSearchText } from "@/lib/search";
import { useResource } from "@/lib/use-resource";

/**
 * The representative and e-mail rows, from the president's public team profile,
 * so a new president needs no code change.
 */
export function ContactPresident({ initialMembers }: { initialMembers: TeamMember[] | null }) {
  const { data: members, status, refresh } = useResource(
    getActiveTeamMembers,
    undefined,
    initialMembers,
  );

  if (!members) {
    return (
      <ContactRow label="Reprezentant">
        {status === "error" ? (
          <LoadError message="Reprezentantul nu poate fi afișat momentan." onRetry={refresh} />
        ) : (
          <ContactPresidentSkeleton />
        )}
      </ContactRow>
    );
  }

  // The whole word, so a vice-president never matches.
  const president = members.find(
    (member) => normalizeSearchText(member.position.trim()) === "presedinte",
  );
  if (!president) return null;

  return (
    <>
      <ContactRow label="Reprezentant">{president.name} (Președinte)</ContactRow>
      {president.contact_email && (
        <ContactRow label="E-mail">
          <a className={contactLinkClass} href={`mailto:${president.contact_email}`}>
            {president.contact_email}
          </a>
        </ContactRow>
      )}
    </>
  );
}

export function ContactPresidentSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Se încarcă reprezentantul...</span>
      <Skeleton className="h-5 w-48 max-w-full" />
    </div>
  );
}
