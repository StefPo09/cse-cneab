"use client";

import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { AdminNotice, formatDate, useAdminAction } from "@/components/admin-shared";
import { SectionTitle } from "@/components/admin-ui";
import { deleteFeedback, getFeedback, updateFeedback } from "@/lib/admin-api";
import type { Feedback } from "@/lib/api";
import { POLL_INTERVALS } from "@/lib/polling";
import { useResource } from "@/lib/use-resource";

const statusLabels: Record<Feedback["status"], string> = {
  new: "Nouă",
  reviewed: "În analiză",
  resolved: "Rezolvată",
  archived: "Arhivată",
  rejected: "Nepotrivită / spam",
};

const loadComplaints = () => getFeedback("sesizare");
const loadIdeas = async () =>
  (await getFeedback()).filter((item) => item.category !== "sesizare");

const sections = {
  complaints: {
    id: "sesizari",
    title: "Sesizări",
    eyebrow: "Necesită atenție",
    emptyMessage: "Nu există sesizări momentan.",
    load: loadComplaints,
  },
  ideas: {
    id: "propuneri",
    title: "Cutia cu idei",
    eyebrow: "Idei și propuneri",
    emptyMessage: "Cutia cu idei este goală momentan.",
    load: loadIdeas,
  },
};

export function AdminFeedback({
  kind,
  isAdmin,
}: {
  kind: keyof typeof sections;
  isAdmin: boolean;
}) {
  const { id, title, eyebrow, emptyMessage, load } = sections[kind];
  const isComplaint = kind === "complaints";
  const feedback = useResource(load, POLL_INTERVALS.feedback);
  const { busy, error, notice, run } = useAdminAction(feedback.refresh);
  const entries = feedback.data ?? [];

  return (
    <div className="space-y-8">
      <AdminNotice
        error={error || (feedback.data ? feedback.error?.message : "")}
        notice={notice}
      />
      <section id={id} className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle
          eyebrow={eyebrow}
          title={title}
          count={entries.filter((item) => item.status === "new").length}
        />
        {!feedback.data ? (
          feedback.status === "error" ? (
            <LoadError message={feedback.error?.message ?? ""} onRetry={feedback.refresh} />
          ) : (
            <AdminListSkeleton label="Se încarcă mesajele..." />
          )
        ) : entries.length === 0 ? (
          <p className="mt-5 text-sm text-text-secondary">{emptyMessage}</p>
        ) : (
          <div className="mt-5 grid gap-4">
            {entries.map((item) => (
              <article
                key={item.id}
                className={`border bg-bg-page p-4 sm:p-5 ${
                  isComplaint
                    ? "border-alert-red/40"
                    : "border-border-subtle"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-bold uppercase tracking-wide ${
                        isComplaint ? "text-alert-red" : "text-brand-emerald"
                      }`}
                    >
                      {isComplaint ? "Sesizare · importantă" : item.category}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-primary">
                      {item.message}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
                      <span>{item.name || "Mesaj anonim"}</span>
                      {item.email && (
                        <a
                          href={`mailto:${item.email}`}
                          className="underline underline-offset-2"
                        >
                          {item.email}
                        </a>
                      )}
                      {item.phone && (
                        <a
                          href={`tel:${item.phone.replace(/[^\d+]/g, "")}`}
                          className="underline underline-offset-2"
                        >
                          {item.phone}
                        </a>
                      )}
                      <time>{formatDate(item.created_at)}</time>
                    </div>
                    {item.delete_after && (
                      <p className="mt-2 text-xs font-semibold text-text-secondary">
                        Se șterge automat la {formatDate(item.delete_after)}.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="sr-only" htmlFor={`feedback-${item.id}`}>
                      Statusul {isComplaint ? "sesizării" : "ideii"}
                    </label>
                    <select
                      id={`feedback-${item.id}`}
                      value={item.status}
                      disabled={busy}
                      onChange={(event) =>
                        void run(
                          () =>
                            updateFeedback(
                              item.id,
                              event.target.value as Feedback["status"],
                            ),
                          `Statusul ${isComplaint ? "sesizării" : "ideii"} a fost actualizat.`,
                        )
                      }
                      className="border border-border-subtle bg-bg-surface px-3 py-2 text-sm"
                    >
                      {Object.entries(statusLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm("Ștergi definitiv acest mesaj?")) {
                            void run(
                              () => deleteFeedback(item.id),
                              "Mesajul a fost șters.",
                            );
                          }
                        }}
                        className="px-2 py-2 text-sm font-semibold text-alert-red hover:bg-alert-red/5 disabled:opacity-50"
                      >
                        Șterge
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
