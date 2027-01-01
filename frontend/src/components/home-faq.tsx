"use client";

import { FaqEntry } from "@/components/faq-entry";
import { LoadError } from "@/components/load-error";
import { FaqSkeletons } from "@/components/skeleton";
import { getPublicFaqs, type Faq } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

const SHOWN = 5;

/** The first questions, in the order set in the admin panel. */
export function HomeFaq({ initialFaqs = null }: { initialFaqs?: Faq[] | null }) {
  const { data: faqs, status, refresh } = useResource(getPublicFaqs, undefined, initialFaqs);

  if (!faqs) {
    return status === "error" ? (
      <LoadError
        message="Întrebările nu au putut fi încărcate. Încearcă din nou puțin mai târziu."
        onRetry={refresh}
      />
    ) : (
      <FaqSkeletons label="Se încarcă întrebările..." />
    );
  }

  // With nothing published the section keeps only its heading and link.
  if (faqs.length === 0) return null;

  return (
    <div className="motion-fade grid gap-3">
      {faqs.slice(0, SHOWN).map((faq) => (
        <FaqEntry key={faq.id} faq={faq} />
      ))}
    </div>
  );
}
