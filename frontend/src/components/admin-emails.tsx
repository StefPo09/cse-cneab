"use client";

import { useState } from "react";

import { getEmailStatus, retryEmail } from "@/lib/admin-api";
import { SectionTitle } from "@/components/admin-ui";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { POLL_INTERVALS } from "@/lib/polling";
import { useResource } from "@/lib/use-resource";

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Operația nu a reușit.";
}

export function AdminEmails() {
  const list = useResource(getEmailStatus, POLL_INTERVALS.emails);
  const status = list.data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function resend(id: number) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await retryEmail(id);
      await list.refresh();
      setNotice("E-mailul va fi trimis din nou.");
    } catch (retryError) {
      setError(errorText(retryError));
    } finally {
      setBusy(false);
    }
  }

  const shownError = error || (list.data && list.error?.message) || "";
  const deliveries = status?.deliveries ?? [];
  const withoutAddress = status?.without_address ?? [];

  return (
    <section id="emailuri" className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle
        title="E-mailuri"
        count={deliveries.filter((item) => item.status === "failed").length}
      />
      {(shownError || notice) && (
        <p
          role={shownError ? "alert" : "status"}
          className={`motion-fade mt-4 text-sm ${shownError ? "text-alert-red" : "text-status-success"}`}
        >
          {shownError || notice}
        </p>
      )}
      {status?.problem && (
        <p className="mt-4 text-sm text-status-warning">{status.problem}</p>
      )}
      {withoutAddress.length > 0 && (
        <p className="mt-4 text-sm text-text-secondary">
          Fără adresă de e-mail: {withoutAddress.join(", ")}.
        </p>
      )}
      {!list.data ? (
        list.status === "error" ? (
          <LoadError message={list.error?.message ?? ""} onRetry={list.refresh} />
        ) : (
          <AdminListSkeleton label="Se încarcă e-mailurile..." />
        )
      ) : deliveries.length === 0 ? (
        <p className="mt-5 text-sm text-text-secondary">
          Nu există e-mailuri în așteptare sau netrimise.
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-border-subtle">
          {deliveries.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-brand-navy">{item.title}</p>
                <p className="text-text-secondary">
                  {item.recipient}
                  {item.address && ` · ${item.address}`}
                  {item.status === "failed" ? " · netrimis" : " · în așteptare"}
                  {item.attempts > 0 && ` · încercări: ${item.attempts}`}
                </p>
                {item.last_error && <p className="text-alert-red">{item.last_error}</p>}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void resend(item.id)}
                className="admin-secondary-button"
              >
                Retrimite
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
