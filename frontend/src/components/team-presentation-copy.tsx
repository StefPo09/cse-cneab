"use client";

import { useEffect, useState } from "react";

import { getPublicTeamPresentation } from "@/lib/api";

const defaultPresentation = {
  title: "Reprezentare, coordonare și inițiativă.",
  description:
    "Biroul executiv (BEx) este echipa care coordonează activitatea Consiliului Școlar al Elevilor și susține reprezentarea elevilor în comunitatea Colegiului. Membrii și funcțiile afișate mai jos sunt cele publicate de CȘE CNEAB.",
};

export function TeamPresentationCopy() {
  const [presentation, setPresentation] = useState(defaultPresentation);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    void getPublicTeamPresentation().then((nextPresentation) => {
      if (!active) return;
      if (nextPresentation) setPresentation(nextPresentation);
      else setUnavailable(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mt-3 grid gap-5 md:grid-cols-[0.7fr_1.3fr] md:gap-12">
      <h2 className="font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl">
        {presentation.title}
      </h2>
      <p className="border-l-2 border-brand-gold pl-5 text-[15px] leading-8 text-text-secondary whitespace-pre-line">
        {unavailable
          ? "Prezentarea BEx nu este disponibilă momentan."
          : presentation.description}
      </p>
    </div>
  );
}
