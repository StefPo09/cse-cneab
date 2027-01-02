"use client";

import { LoadError } from "@/components/load-error";
import { AdminFormSkeleton } from "@/components/skeleton";
import { AdminNotice, useAdminAction } from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { createFaq, deleteAdminFaq, getAdminFaqs, updateAdminFaq } from "@/lib/admin-api";
import { FAQ_CATEGORIES, type Faq, type FaqInput } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

const STATUS_LABELS: Record<Faq["status"], string> = {
  draft: "Ciornă",
  published: "Publicată",
  archived: "Arhivată",
};

const categoryKeys = Object.keys(FAQ_CATEGORIES);

function readForm(form: HTMLFormElement): FaqInput {
  const values = new FormData(form);
  return {
    question: String(values.get("question") ?? "").trim(),
    answer: String(values.get("answer") ?? "").trim(),
    category: String(values.get("category") ?? "about") as Faq["category"],
    display_order: Number(values.get("display_order") ?? 0),
    status: String(values.get("status") ?? "draft") as Faq["status"],
  };
}

function FaqFields({ faq }: { faq?: Faq }) {
  return (
    <>
      <Field label="Întrebare">
        <input
          name="question"
          defaultValue={faq?.question}
          required
          maxLength={300}
          className="admin-input"
        />
      </Field>
      <Field label="Răspuns">
        <textarea
          name="answer"
          defaultValue={faq?.answer}
          required
          maxLength={5000}
          rows={5}
          className="admin-input resize-y"
        />
      </Field>
      <Field label="Categorie">
        <select name="category" defaultValue={faq?.category} className="admin-input">
          {Object.entries(FAQ_CATEGORIES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Ordine de afișare (numerele mici apar primele)">
        <input
          name="display_order"
          type="number"
          min={0}
          max={10000}
          required
          defaultValue={faq?.display_order ?? 0}
          className="admin-input"
        />
      </Field>
      <Field label="Stare">
        <select name="status" defaultValue={faq?.status} className="admin-input">
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

export function AdminFaq({ isAdmin }: { isAdmin: boolean }) {
  const { data, error: loadError, status, refresh } = useResource(getAdminFaqs);
  const { busy, error, notice, run } = useAdminAction(refresh);
  const faqs = [...(data ?? [])].sort(
    (first, second) =>
      categoryKeys.indexOf(first.category) - categoryKeys.indexOf(second.category) ||
      first.display_order - second.display_order ||
      first.id - second.id,
  );

  return (
    <section id="intrebari" className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle
        eyebrow={isAdmin ? "Administrator" : "Președinte"}
        title="Întrebări frecvente"
      />
      {!data ? (
        status === "error" ? (
          <LoadError
            message={loadError?.message ?? "Nu am putut încărca întrebările."}
            onRetry={refresh}
          />
        ) : (
          <AdminFormSkeleton label="Se încarcă întrebările..." />
        )
      ) : (
        <div className="mt-6 grid gap-6">
          <AdminNotice error={error || loadError?.message} notice={notice} />
          <p className="text-sm text-text-secondary">
            Publică doar răspunsuri verificate. Nu include date de contact personale
            fără acordul persoanei.
            {!isAdmin && " Modificarea și ștergerea întrebărilor rămân la administrator."}
          </p>
          <form
            aria-label="Întrebare nouă"
            className="grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const saved = await run(
                () => createFaq(readForm(form)),
                "Întrebarea a fost adăugată.",
              );
              if (saved) form.reset();
            }}
          >
            <FaqFields />
            <button disabled={busy} className="admin-primary-button w-fit">
              Adaugă întrebarea
            </button>
          </form>
          <div className="grid gap-2 border-t border-border-subtle pt-6">
            {faqs.length === 0 ? (
              <p className="text-sm text-text-secondary">Nu există întrebări încă.</p>
            ) : (
              faqs.map((faq) => (
                <details
                  key={faq.id}
                  className="motion-disclosure border border-border-subtle px-3 py-3"
                >
                  <summary className="cursor-pointer break-words text-sm font-semibold text-brand-navy">
                    {faq.question} · {FAQ_CATEGORIES[faq.category]} ·{" "}
                    {STATUS_LABELS[faq.status]}
                  </summary>
                  {isAdmin ? (
                    <>
                      <form
                        className="mt-3 grid gap-3"
                        onSubmit={async (event) => {
                          event.preventDefault();
                          const form = event.currentTarget;
                          await run(
                            () => updateAdminFaq(faq.id, readForm(form)),
                            "Întrebarea a fost actualizată.",
                          );
                        }}
                      >
                        <FaqFields faq={faq} />
                        <button disabled={busy} className="admin-secondary-button w-fit">
                          Salvează întrebarea
                        </button>
                      </form>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm("Ștergi definitiv această întrebare?")) {
                            void run(() => deleteAdminFaq(faq.id), "Întrebarea a fost ștearsă.");
                          }
                        }}
                        className="mt-3 text-xs font-semibold text-alert-red hover:underline"
                      >
                        Șterge întrebarea
                      </button>
                    </>
                  ) : (
                    <p className="mt-3 whitespace-pre-line break-words text-sm text-text-secondary">
                      {faq.answer}
                    </p>
                  )}
                </details>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
