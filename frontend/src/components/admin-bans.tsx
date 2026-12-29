"use client";

import { useState } from "react";

import { getLoginBans, removeLoginBan } from "@/lib/admin-api";
import type { LoginBan } from "@/lib/api";
import { SectionTitle } from "@/components/admin-ui";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { POLL_INTERVALS } from "@/lib/polling";
import { useResource } from "@/lib/use-resource";

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Operația nu a reușit.";
}

export function AdminBans() {
  const list = useResource(getLoginBans, POLL_INTERVALS.loginBans);
  const bans = list.data ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function unban(ban: LoginBan) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await removeLoginBan(ban.id);
      await list.refresh();
      setNotice("Browserul a fost deblocat.");
    } catch (unbanError) {
      setError(errorText(unbanError));
    } finally {
      setBusy(false);
    }
  }

  const shownError = error || (list.data && list.error?.message) || "";

  return (
    <section id="browsere-blocate" className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle title="Browsere blocate" count={bans.length} />
      {(shownError || notice) && (
        <p
          role={shownError ? "alert" : "status"}
          className={`motion-fade mt-4 text-sm ${shownError ? "text-alert-red" : "text-status-success"}`}
        >
          {shownError || notice}
        </p>
      )}
      {!list.data ? (
        list.status === "error" ? (
          <LoadError message={list.error?.message ?? ""} onRetry={list.refresh} />
        ) : (
          <AdminListSkeleton label="Se încarcă browserele blocate..." />
        )
      ) : bans.length === 0 ? (
        <p className="mt-5 text-sm text-text-secondary">
          Nu există browsere blocate.
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-border-subtle">
          {bans.map((ban) => (
            <li key={ban.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
              <div className="text-sm">
                <p className="font-semibold text-brand-navy">
                  {ban.browser ?? "Browser necunoscut"}
                </p>
                <p className="text-text-secondary">
                  {ban.username ? `Cont încercat: ${ban.username}` : "Cont inexistent"}
                  {ban.banned_at &&
                    ` · ${new Intl.DateTimeFormat("ro-RO", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(ban.banned_at))}`}
                  {` · ${ban.id.slice(0, 12)}`}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void unban(ban)}
                className="admin-secondary-button"
              >
                Deblochează
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
