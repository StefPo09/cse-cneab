"use client";

import { getPublicTeamPresentation, type TeamPresentation } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

const defaultPresentation = {
  title: "Reprezentare, coordonare și inițiativă.",
  description:
    "Biroul executiv (BEx) este echipa care coordonează activitatea Consiliului Școlar al Elevilor și susține reprezentarea elevilor în comunitatea Colegiului. Membrii și funcțiile afișate mai jos sunt cele publicate de CȘE CNEAB.",
};

export function PresentationText({
  title = defaultPresentation.title,
  description = defaultPresentation.description,
  unavailable = false,
}: {
  title?: string;
  description?: string;
  unavailable?: boolean;
}) {
  return (
    <div className="mt-3 grid gap-5 md:grid-cols-[0.7fr_1.3fr] md:gap-12">
      <h2 className="font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl">
        {title}
      </h2>
      <p className="border-l-2 border-brand-gold pl-5 text-[15px] leading-8 text-text-secondary whitespace-pre-line">
        {unavailable
          ? "Prezentarea BEx nu este disponibilă momentan."
          : description}
      </p>
    </div>
  );
}

export function TeamPresentationCopy({
  initialPresentation,
}: {
  initialPresentation: TeamPresentation | null;
}) {
  const { data, status } = useResource(getPublicTeamPresentation, undefined, initialPresentation);

  return (
    <PresentationText
      title={data?.title}
      description={data?.description}
      unavailable={status === "error"}
    />
  );
}
