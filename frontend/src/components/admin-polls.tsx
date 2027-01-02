"use client";

import { LoadError } from "@/components/load-error";
import { AdminFormSkeleton } from "@/components/skeleton";
import {
  AdminNotice,
  formatDate,
  localDateTimeToUtc,
  toLocalDateTime,
  useAdminAction,
} from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { createPoll, deleteAdminPoll, getAdminPolls, updateAdminPoll } from "@/lib/admin-api";
import type { AdminPoll } from "@/lib/api";
import { POLL_INTERVALS } from "@/lib/polling";
import { useResource } from "@/lib/use-resource";

/** Polls are managed by the whole executive board and the administrator. */
export function AdminPolls() {
  const resource = useResource(getAdminPolls, POLL_INTERVALS.polls);
  const { busy, error, notice, run } = useAdminAction(resource.refresh);
  const polls = resource.data;
  const loadError = resource.error?.message;

  if (polls === null) {
    return (
      <section id="sondaje" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle title="Sondaje" />
        {loadError ? (
          <LoadError message={loadError} onRetry={() => void resource.refresh()} />
        ) : (
          <AdminFormSkeleton label="Se încarcă sondajele..." />
        )}
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <AdminNotice error={error || loadError} notice={notice} />
      <section id="sondaje" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle
          eyebrow="Biroul executiv"
          title="Sondaje"
          count={polls.filter((poll) => poll.status === "open").length}
        />
        <div className="mt-6">
          <p className="text-sm text-text-secondary">
            Rezultatele se actualizează automat la fiecare 5 secunde.
          </p>
      {polls.length === 0 ? (
        <p className="mt-4 text-sm text-text-secondary">
          Nu există sondaje încă.
        </p>
      ) : (
        <div className="mt-4 grid gap-3">
          {polls.map((poll) => {
            const totalVotes = poll.options.reduce(
              (sum, option) => sum + option.vote_count,
              0,
            );
            return (
              <article
                key={poll.id}
                className="border border-border-subtle px-3 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-brand-navy">
                    {poll.question}
                  </h4>
                  <span className="text-xs text-text-secondary">
                    {poll.status}
                  </span>
                </div>
                {poll.description && (
                  <p className="mt-1 text-sm text-text-secondary">
                    {poll.description}
                  </p>
                )}
                {poll.closes_at && (
                  <p className="mt-2 text-xs text-text-secondary">
                    Se închide la: {formatDate(poll.closes_at)}
                  </p>
                )}
                <ul className="mt-3 grid gap-2">
                  {poll.options.map((option) => {
                    const percentage =
                      totalVotes === 0
                        ? 0
                        : Math.round((option.vote_count / totalVotes) * 100);
                    return (
                      <li key={option.id} className="text-sm">
                        <div className="flex justify-between gap-3">
                          <span>{option.text}</span>
                          <span className="font-semibold">
                            {option.vote_count} ({percentage}%)
                          </span>
                        </div>
                        <div className="mt-1 h-2 bg-bg-page">
                          <div
                            className="poll-bar h-full bg-brand-navy"
                            style={{ transform: `scaleX(${percentage / 100})` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-xs text-text-secondary">
                  Total voturi: {totalVotes}
                </p>
              </article>
            );
          })}
        </div>
      )}
      <form
        className="mt-4 grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const saved = await run(
            () =>
              createPoll({
                question: String(values.get("question") ?? "").trim(),
                description:
                  String(values.get("description") ?? "").trim() || null,
                options: String(values.get("options") ?? "")
                  .split("\n")
                  .map((text) => text.trim())
                  .filter(Boolean)
                  .map((text) => ({ text })),
                status: values.get("is_open") === "on" ? "open" : "draft",
                opens_at: localDateTimeToUtc(
                  String(values.get("opens_at") ?? ""),
                ),
                closes_at: localDateTimeToUtc(
                  String(values.get("closes_at") ?? ""),
                ),
              }),
            "Sondajul a fost creat.",
          );
          if (saved) form.reset();
        }}
      >
        <Field label="Întrebare">
          <input name="question" required maxLength={300} className="admin-input" />
        </Field>
        <Field label="Descriere (opțional)">
          <textarea name="description" rows={2} className="admin-input resize-y" />
        </Field>
        <Field label="Opțiuni (una pe rând, minimum două)">
          <textarea name="options" required rows={4} className="admin-input resize-y" />
        </Field>
        <Field label="Deschide la (opțional)">
          <input name="opens_at" type="datetime-local" className="admin-input" />
        </Field>
        <Field label="Data și ora închiderii (opțional)">
          <input name="closes_at" type="datetime-local" className="admin-input" />
        </Field>
        <p className="text-xs text-text-secondary">
          După această oră, sondajul nu va mai accepta voturi. Dacă lași
          câmpul necompletat, închiderea trebuie făcută manual.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input name="is_open" type="checkbox" />
          Deschide sondajul imediat
        </label>
        <button disabled={busy} className="admin-primary-button w-fit">
          Creează sondajul
        </button>
      </form>
      <div className="mt-4 grid gap-2">
        {polls.map((poll) => (
          <details
            key={poll.id}
            className="motion-disclosure border border-border-subtle px-3 py-3"
          >
            <summary className="cursor-pointer text-sm font-semibold text-brand-navy">
              {poll.question} · {poll.status}
            </summary>
            <form
              className="mt-3 grid gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                await run(
                  () =>
                    updateAdminPoll(poll.id, {
                      question: String(values.get("question") ?? ""),
                      description:
                        String(values.get("description") ?? "") || null,
                      status: String(values.get("status") ?? "draft") as AdminPoll["status"],
                      opens_at: localDateTimeToUtc(
                        String(values.get("opens_at") ?? ""),
                      ),
                      closes_at: localDateTimeToUtc(
                        String(values.get("closes_at") ?? ""),
                      ),
                    }),
                  "Sondajul a fost actualizat.",
                );
              }}
            >
              <Field label="Întrebare">
                <input
                  name="question"
                  defaultValue={poll.question}
                  required
                  className="admin-input"
                />
              </Field>
              <Field label="Descriere">
                <textarea
                  name="description"
                  defaultValue={poll.description ?? ""}
                  rows={2}
                  className="admin-input resize-y"
                />
              </Field>
              <Field label="Status">
                <select
                  name="status"
                  defaultValue={poll.status}
                  className="admin-input"
                >
                  <option value="draft">Ciornă</option>
                  <option value="open">Deschis</option>
                  <option value="closed">Închis</option>
                  <option value="archived">Arhivat</option>
                </select>
              </Field>
              <Field label="Deschide la (opțional)">
                <input
                  name="opens_at"
                  type="datetime-local"
                  defaultValue={toLocalDateTime(poll.opens_at ?? "")}
                  className="admin-input"
                />
              </Field>
              <Field label="Data și ora închiderii (opțional)">
                <input
                  name="closes_at"
                  type="datetime-local"
                  defaultValue={toLocalDateTime(poll.closes_at ?? "")}
                  className="admin-input"
                />
              </Field>
              <p className="text-xs text-text-secondary">
                Opțiuni și voturi:{" "}
                {poll.options
                  .map((option) => `${option.text} (${option.vote_count})`)
                  .join(" · ")}
              </p>
              <button disabled={busy} className="admin-secondary-button w-fit">
                Salvează sondajul
              </button>
            </form>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Ștergi acest sondaj și voturile asociate?")) {
                  void run(
                    () => deleteAdminPoll(poll.id),
                    "Sondajul a fost șters.",
                  );
                }
              }}
              className="mt-3 text-xs font-semibold text-alert-red hover:underline"
            >
              Șterge sondajul
            </button>
          </details>
        ))}
      </div>
        </div>
      </section>
    </div>
  );
}
