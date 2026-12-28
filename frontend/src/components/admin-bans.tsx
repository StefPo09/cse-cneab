"use client";

import { useEffect, useState } from "react";

import { getLoginBans, removeLoginBan, type LoginBan } from "@/lib/api";
import { SectionTitle } from "@/components/admin-ui";

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Operația nu a reușit.";
}

export function AdminBans() {
  const [bans, setBans] = useState<LoginBan[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const load = () =>
      getLoginBans()
        .then((items) => {
          if (active) setBans(items);
        })
        .catch((loadError: unknown) => {
          if (active) setError(errorText(loadError));
        });
    void load();
    const interval = window.setInterval(load, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  async function unban(ban: LoginBan) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await removeLoginBan(ban.id);
      setBans(await getLoginBans());
      setNotice("Browserul a fost deblocat.");
    } catch (unbanError) {
      setError(errorText(unbanError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="browsere-blocate" className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle title="Browsere blocate" count={bans.length} />
      {(error || notice) && (
        <p
          role={error ? "alert" : "status"}
          className={`motion-fade mt-4 text-sm ${error ? "text-alert-red" : "text-status-success"}`}
        >
          {error || notice}
        </p>
      )}
      {bans.length === 0 ? (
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
