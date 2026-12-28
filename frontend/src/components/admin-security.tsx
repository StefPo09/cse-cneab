"use client";

import { useState, type FormEvent } from "react";

import {
  addPasskey,
  confirmWithPasskey,
  confirmWithPassword,
  getSecurityActivity,
  getSecurityOverview,
  removePasskey,
  renamePasskey,
  revokeOtherSessions,
  revokeSession,
  type Passkey,
  type SecurityEvent,
} from "@/lib/api";
import { AdminNotice, formatDate, useAdminAction } from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { useResource } from "@/lib/use-resource";
import { passkeyErrorMessage, usePasskeySupport } from "@/lib/webauthn";

const TRANSPORTS: Record<string, string> = {
  internal: "pe dispozitiv",
  hybrid: "telefon (QR)",
  usb: "USB",
  nfc: "NFC",
  ble: "Bluetooth",
  "smart-card": "smart card",
};

const METHODS: Record<string, string> = { password: "parolă", passkey: "passkey" };

const EVENTS: Record<string, string> = {
  passkey_added: "Passkey adăugat",
  passkey_renamed: "Passkey redenumit",
  passkey_removed: "Passkey eliminat",
  passkeys_reset: "Passkey-uri eliminate de administrator",
  session_revoked: "Sesiune închisă",
  sessions_revoked: "Celelalte sesiuni închise",
  password_changed: "Parolă schimbată",
  password_reset: "Parolă resetată prin e-mail",
  password_reset_by_admin: "Parolă resetată de administrator",
};

function eventLabel(item: SecurityEvent) {
  if (item.event === "login") {
    return item.success ? "Autentificare reușită" : "Autentificare nereușită";
  }
  if (item.event === "confirm") return "Confirmare a identității nereușită";
  return EVENTS[item.event] ?? item.event;
}

/** WebAuthn errors need translating; API errors already are. */
async function readable<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw new Error(passkeyErrorMessage(error));
  }
}

export function AdminSecurity() {
  const overview = useResource(getSecurityOverview);
  const activity = useResource(getSecurityActivity);
  const supported = usePasskeySupport();
  const { busy, error, notice, run } = useAdminAction(() =>
    Promise.all([overview.refresh(), activity.refresh()]),
  );
  const [removing, setRemoving] = useState<number | null>(null);

  if (!overview.data) {
    return (
      <section id="securitate" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle title="Securitate" />
        {overview.status === "error" ? (
          <LoadError message={overview.error?.message ?? ""} onRetry={overview.refresh} />
        ) : (
          <AdminListSkeleton label="Se încarcă securitatea contului..." />
        )}
      </section>
    );
  }

  const { passkeys, sessions, confirmed_until: confirmedUntil } = overview.data;
  // The server decides; this only says what it last answered.
  const confirmed = confirmedUntil !== null;
  const change = async (action: () => Promise<unknown>, success: string) => {
    const done = await run(() => readable(action), success);
    // A failure may mean that the confirmation has just expired.
    if (!done) await overview.refresh();
    return done;
  };

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    if (await change(() => confirmWithPassword(password), "Identitate confirmată.")) {
      form.reset();
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const label = String(new FormData(form).get("label") ?? "").trim();
    if (await change(() => addPasskey(label), "Passkey-ul a fost adăugat.")) {
      form.reset();
    }
  }

  const passkeyItem = (passkey: Passkey) => (
    <li
      key={passkey.id}
      aria-label={`Passkey ${passkey.label}`}
      className="grid gap-2 border border-border-subtle bg-bg-page p-4 text-sm"
    >
      <p className="font-semibold text-brand-navy">{passkey.label}</p>
      <p className="text-text-secondary">
        Adăugat: {formatDate(passkey.created_at)} · Folosit ultima dată:{" "}
        {passkey.last_used_at ? formatDate(passkey.last_used_at) : "niciodată"}
      </p>
      <p className="text-text-secondary">
        {passkey.transports.length > 0 &&
          `Conectare: ${passkey.transports.map((name) => TRANSPORTS[name] ?? name).join(", ")} · `}
        {passkey.backed_up
          ? "Sincronizat (poate fi disponibil pe mai multe dispozitive)"
          : passkey.backup_eligible
            ? "Poate fi sincronizat"
            : "Nu este sincronizat"}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const label = String(new FormData(event.currentTarget).get("label") ?? "");
            void change(() => renamePasskey(passkey.id, label), "Numele a fost schimbat.");
          }}
        >
          <Field label="Nume">
            <input
              name="label"
              defaultValue={passkey.label}
              required
              maxLength={60}
              className="admin-input"
            />
          </Field>
          <button type="submit" disabled={busy} className="admin-secondary-button">
            Redenumește
          </button>
        </form>
        {removing === passkey.id ? (
          <>
            <button
              type="button"
              autoFocus
              disabled={busy || !confirmed}
              onClick={() => {
                setRemoving(null);
                void change(() => removePasskey(passkey.id), "Passkey-ul a fost eliminat.");
              }}
              className="admin-secondary-button"
            >
              Confirmă eliminarea
            </button>
            <button
              type="button"
              onClick={() => setRemoving(null)}
              className="admin-secondary-button"
            >
              Renunță
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy || !confirmed}
            onClick={() => setRemoving(passkey.id)}
            className="admin-secondary-button"
          >
            Elimină
          </button>
        )}
      </div>
    </li>
  );

  return (
    <div className="space-y-8">
      <AdminNotice error={error} notice={notice} />
      <section id="securitate" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle title="Securitate" />
        <p className="mt-4 text-sm text-text-secondary">
          Passkey-uri: {passkeys.length} · Sesiuni active: {sessions.length}
        </p>

        <h3 className="mt-6 font-serif text-lg font-bold text-brand-navy">
          Confirmă identitatea
        </h3>
        {confirmed ? (
          <p className="mt-2 text-sm text-status-success">
            Identitate confirmată până la {formatDate(confirmedUntil)}.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-text-secondary">
              Este necesar înainte de a adăuga sau elimina un passkey și de a
              închide toate celelalte sesiuni.
            </p>
            <form onSubmit={handleConfirm} className="mt-3 flex flex-wrap items-end gap-3">
              <Field label="Parola actuală">
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={256}
                  className="admin-input"
                />
              </Field>
              <button type="submit" disabled={busy} className="admin-primary-button">
                Confirmă cu parola
              </button>
              {supported && passkeys.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void change(confirmWithPasskey, "Identitate confirmată.")}
                  className="admin-secondary-button"
                >
                  Confirmă cu passkey
                </button>
              )}
            </form>
          </>
        )}

        <h3 className="mt-7 font-serif text-lg font-bold text-brand-navy">Passkey-uri</h3>
        <p className="mt-2 text-sm text-text-secondary">
          Te poți autentifica fără parolă folosind telefonul, calculatorul sau o
          cheie de securitate. Un passkey sincronizat poate apărea pe mai multe
          dispozitive, în funcție de furnizorul tău. Parola rămâne valabilă.
        </p>
        {passkeys.length === 0 ? (
          <p className="mt-3 text-sm text-text-secondary">Nu ai niciun passkey.</p>
        ) : (
          <ul className="mt-4 grid gap-3">{passkeys.map(passkeyItem)}</ul>
        )}
        {supported === false ? (
          <p className="mt-4 text-sm text-status-warning">
            Browserul tău nu acceptă passkey-uri.
          </p>
        ) : (
          <form onSubmit={handleAdd} className="mt-4 flex flex-wrap items-end gap-3">
            <Field label="Numele noului passkey">
              <input
                name="label"
                required
                maxLength={60}
                placeholder="Telefonul meu"
                className="admin-input"
              />
            </Field>
            <button
              type="submit"
              disabled={busy || !confirmed || !supported}
              className="admin-primary-button"
            >
              Adaugă passkey
            </button>
          </form>
        )}
      </section>

      <section className="admin-panel p-5 sm:p-7">
        <SectionTitle title="Sesiuni active" />
        <ul className="mt-4 divide-y divide-border-subtle">
          {sessions.map((session) => (
            <li key={session.ref} className="flex flex-wrap items-center justify-between gap-4 py-3">
              <div className="text-sm">
                <p className="font-semibold text-brand-navy">
                  {session.browser ?? "Browser necunoscut"}
                  {session.current && " (sesiunea aceasta)"}
                </p>
                <p className="text-text-secondary">
                  Începută: {formatDate(session.created_at)}
                  {session.last_seen_at &&
                    ` · Ultima activitate: ${formatDate(session.last_seen_at)}`}
                  {session.method && ` · cu ${METHODS[session.method] ?? session.method}`}
                </p>
              </div>
              {!session.current && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void change(() => revokeSession(session.ref), "Sesiunea a fost închisă.")
                  }
                  className="admin-secondary-button"
                >
                  Închide sesiunea
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={busy || !confirmed || sessions.length < 2}
          onClick={() =>
            void change(revokeOtherSessions, "Celelalte sesiuni au fost închise.")
          }
          className="admin-secondary-button mt-3"
        >
          Închide celelalte sesiuni
        </button>
      </section>

      <section className="admin-panel p-5 sm:p-7">
        <SectionTitle title="Activitate recentă" />
        {!activity.data ? (
          activity.status === "error" ? (
            <LoadError message={activity.error?.message ?? ""} onRetry={activity.refresh} />
          ) : (
            <AdminListSkeleton label="Se încarcă activitatea..." />
          )
        ) : activity.data.length === 0 ? (
          <p className="mt-4 text-sm text-text-secondary">Nu există activitate.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border-subtle">
            {activity.data.map((item) => (
              <li key={item.id} className="py-2 text-sm">
                <span className={`font-semibold ${item.success ? "text-brand-navy" : "text-alert-red"}`}>
                  {eventLabel(item)}
                </span>
                <span className="text-text-secondary">
                  {item.method && ` · ${METHODS[item.method] ?? item.method}`}
                  {` · ${formatDate(item.created_at)}`}
                  {item.browser && ` · ${item.browser}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
