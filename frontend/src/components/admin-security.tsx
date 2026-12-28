"use client";

import { useState, type FormEvent } from "react";

import {
  ApiError,
  getSecurity,
  security,
  type AuthenticatorSetup,
  type SecondFactor,
  type SecurityEvent,
  type SecurityOverview,
} from "@/lib/api";
import { Field, SectionTitle } from "@/components/admin-ui";
import { formatDate, useAdminAction } from "@/components/admin-shared";
import { LoadError } from "@/components/load-error";
import { METHOD_LABELS } from "@/components/second-factor-form";
import { AdminListSkeleton } from "@/components/skeleton";
import { useResource } from "@/lib/use-resource";

const EVENT_LABELS: Record<string, string> = {
  login: "Autentificare",
  reauth: "Confirmarea identității",
  setup: "Cod de configurare",
  password_changed: "Parolă schimbată",
  password_reset: "Parolă resetată prin e-mail",
  email_changed: "Adresa de e-mail schimbată",
  email_2fa_enabled: "Verificare pe e-mail activată",
  email_2fa_disabled: "Verificare pe e-mail dezactivată",
  authenticator_added: "Aplicație de autentificare adăugată",
  authenticator_removed: "Aplicație de autentificare eliminată",
  preferred_method_changed: "Metoda preferată schimbată",
  recovery_codes_regenerated: "Coduri de recuperare regenerate",
  recovery_code_used: "Cod de recuperare folosit",
  two_factor_disabled: "Autentificare în doi pași dezactivată",
  session_revoked: "Sesiune închisă",
  other_sessions_revoked: "Celelalte sesiuni închise",
  admin_recovery_requested: "Recuperare cerută de administrator",
  admin_recovery: "Resetare de către administrator",
  admin_role_removed: "Rolul de administrator retras",
};

const METHOD_NAMES: Record<string, string> = {
  password: "parolă",
  totp: "aplicație de autentificare",
  email: "cod pe e-mail",
  recovery: "cod de recuperare",
};

const hintClass = "text-sm leading-6 text-text-secondary";
const headingClass = "font-serif text-lg font-bold text-brand-navy";

function eventText(event: SecurityEvent) {
  return [
    EVENT_LABELS[event.event] ?? event.event,
    event.outcome === "failure" ? "eșuată" : "reușită",
    event.method ? METHOD_NAMES[event.method] : null,
    event.browser,
    event.by_admin ? "de către un administrator" : null,
    formatDate(event.created_at),
  ]
    .filter(Boolean)
    .join(" · ");
}

function downloadCodes(codes: string[]) {
  const text = [
    "Coduri de recuperare — CȘE CNEAB",
    "",
    "Fiecare cod poate fi folosit o singură dată.",
    "Păstrează acest fișier într-un loc privat și sigur; oricine îl are poate trece de verificare.",
    "",
    ...codes,
    "",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "coduri-recuperare-cse.txt";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RecoveryCodes({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const [message, setMessage] = useState("");

  return (
    <div role="region" aria-label="Coduri de recuperare noi" className="grid gap-3 border border-brand-gold bg-bg-page p-4">
      <h3 className={headingClass}>Salvează codurile de recuperare</h3>
      <p className="text-sm leading-6">
        Nu vor mai fi afișate. Fiecare funcționează o singură dată, dacă nu ai acces la celelalte metode.
        Copiază-le într-un loc sigur sau descarcă fișierul; acesta este creat în browser și nu este
        păstrat de server. Dacă îl pierzi, generează coduri noi.
      </p>
      <ul className="grid gap-1 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="admin-primary-button"
          onClick={() => {
            try {
              downloadCodes(codes);
              setMessage("Descărcarea a început. Verifică dosarul de descărcări.");
            } catch {
              setMessage("Fișierul nu a putut fi descărcat. Copiază codurile manual.");
            }
          }}
        >
          Descarcă codurile (.txt)
        </button>
        <button type="button" className="admin-secondary-button" onClick={onClose}>
          Am salvat codurile
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}

function Reauthentication({
  overview,
  onConfirmed,
}: {
  overview: SecurityOverview;
  onConfirmed: () => Promise<void>;
}) {
  const methods: SecondFactor[] = [];
  if (overview.authenticators.length > 0) methods.push("totp");
  if (overview.email.enabled && !overview.email.needs_verification) methods.push("email");
  if (overview.enabled && overview.recovery_codes_remaining > 0) methods.push("recovery");
  const [method, setMethod] = useState<SecondFactor | undefined>(methods[0]);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const action = useAdminAction(async () => {});

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const confirmed = await action.run(
      () => security.reauthenticate(password, overview.enabled ? method : undefined, code || undefined),
      "Identitatea a fost confirmată.",
    );
    if (confirmed) await onConfirmed();
  }

  return (
    <form onSubmit={handleSubmit} className="grid max-w-md gap-3">
      <h3 className={headingClass}>Confirmă identitatea</h3>
      <p className={hintClass}>Modificările de mai jos cer o confirmare, valabilă 10 minute.</p>
      <Field label="Parola actuală">
        <input
          type="password"
          autoComplete="current-password"
          required
          maxLength={256}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="admin-input"
        />
      </Field>
      {overview.enabled && (
        <>
          <Field label="Metoda de verificare">
            <select
              value={method}
              onChange={(event) => setMethod(event.target.value as SecondFactor)}
              className="admin-input"
            >
              {methods.map((item) => (
                <option key={item} value={item}>
                  {METHOD_LABELS[item]}
                </option>
              ))}
            </select>
          </Field>
          {method === "email" && (
            <button
              type="button"
              disabled={action.busy || !password}
              onClick={() =>
                void action.run(() => security.sendReauthCode(password), "Am trimis codul pe e-mail.")
              }
              className="admin-secondary-button"
            >
              Trimite codul
            </button>
          )}
          <Field label="Cod de verificare">
            <input
              required
              maxLength={40}
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="admin-input"
            />
          </Field>
        </>
      )}
      {(action.error || action.notice) && (
        <p
          role={action.error ? "alert" : "status"}
          className={`text-sm ${action.error ? "text-alert-red" : "text-status-success"}`}
        >
          {action.error || action.notice}
        </p>
      )}
      <button type="submit" disabled={action.busy} className="admin-primary-button">
        Confirmă identitatea
      </button>
    </form>
  );
}

function CodeForm({
  label,
  busy,
  onConfirm,
  onCancel,
}: {
  label: string;
  busy: boolean;
  onConfirm: (code: string) => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(String(new FormData(event.currentTarget).get("code") ?? "").trim());
      }}
    >
      <Field label={label}>
        <input
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          className="admin-input"
        />
      </Field>
      <button type="submit" disabled={busy} className="admin-primary-button">
        Confirmă
      </button>
      <button type="button" onClick={onCancel} className="admin-secondary-button">
        Renunță
      </button>
    </form>
  );
}

export function AdminSecurity() {
  const resource = useResource(getSecurity);
  const [setup, setSetup] = useState<AuthenticatorSetup | null>(null);
  const [emailPending, setEmailPending] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const action = useAdminAction(resource.refresh);

  if (!resource.data) {
    return (
      <section id="securitate" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle title="Securitate" />
        {resource.status === "error" ? (
          <LoadError message={resource.error?.message ?? ""} onRetry={resource.refresh} />
        ) : (
          <AdminListSkeleton label="Se încarcă setările de securitate..." />
        )}
      </section>
    );
  }

  const { overview, sessions, events } = resource.data;
  const confirmed = overview.reauthenticated_until !== null;
  const locked = action.busy || !confirmed;
  const emailWorks = overview.email.enabled && !overview.email.needs_verification;
  // Removing the last usable method is only possible by turning everything off.
  const usable = overview.authenticators.length + (emailWorks ? 1 : 0);

  /** Runs a change; when the confirmation has expired, asks for it again. */
  const run = (change: () => Promise<unknown>, success: string) =>
    action.run(async () => {
      try {
        await change();
      } catch (changeError) {
        if (changeError instanceof ApiError && changeError.status === 428) await resource.refresh();
        throw changeError;
      }
    }, success);

  const showCodes = (result: { recovery_codes: string[] | null }) => {
    if (result.recovery_codes) setCodes(result.recovery_codes);
  };

  return (
    <section id="securitate" className="admin-panel grid scroll-mt-6 gap-7 p-5 sm:p-7">
      <div>
        <SectionTitle title="Securitate" />
        <p className="mt-4 text-sm font-semibold">
          Autentificare în doi pași: {overview.enabled ? "activată" : "dezactivată"}
        </p>
        <p className={hintClass}>
          Este opțională. O aplicație de autentificare protejează mai bine decât codurile pe e-mail:
          cine îți sparge căsuța de e-mail poate citi codurile primite acolo.
        </p>
        <p className={hintClass}>
          Coduri de recuperare rămase: {overview.recovery_codes_remaining} · Sesiuni active:{" "}
          {overview.active_sessions}
        </p>
        {!overview.available && (
          <p role="alert" className="mt-2 text-sm text-alert-red">
            Autentificarea în doi pași nu este configurată pe server.
          </p>
        )}
      </div>

      {(action.error || action.notice) && (
        <p
          role={action.error ? "alert" : "status"}
          className={`text-sm ${action.error ? "text-alert-red" : "text-status-success"}`}
        >
          {action.error || action.notice}
        </p>
      )}

      {codes && <RecoveryCodes codes={codes} onClose={() => setCodes(null)} />}

      {confirmed ? (
        <p className="text-sm text-status-success">
          Identitate confirmată până la {formatDate(overview.reauthenticated_until!)}.
        </p>
      ) : (
        <Reauthentication key={String(overview.enabled)} overview={overview} onConfirmed={resource.refresh} />
      )}

      <div className="grid gap-3">
        <h3 className={headingClass}>Aplicații de autentificare</h3>
        {overview.authenticators.length === 0 ? (
          <p className={hintClass}>Nicio aplicație adăugată.</p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {overview.authenticators.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold text-brand-navy">{item.label}</p>
                  <p className="text-text-secondary">
                    Adăugată {formatDate(item.enabled_at)} ·{" "}
                    {item.last_used_at ? `folosită ${formatDate(item.last_used_at)}` : "nefolosită"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={locked || usable <= 1}
                  aria-label={`Elimină ${item.label}`}
                  onClick={() =>
                    void run(() => security.removeAuthenticator(item.id), "Aplicația a fost eliminată.")
                  }
                  className="admin-secondary-button"
                >
                  Elimină
                </button>
              </li>
            ))}
          </ul>
        )}
        {setup ? (
          <div className="grid gap-3 border border-border-subtle bg-bg-page p-4">
            <p className="text-sm leading-6">
              Scanează codul QR sau introdu manual cheia. Sunt secrete: oricine le are poate genera
              coduri în numele tău.
            </p>
            {/* A data URI made by our server; next/image would add nothing. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="Cod QR pentru aplicația de autentificare" className="h-48 w-48" />
            <p className="break-all text-sm">
              Cheie manuală: <code>{setup.secret}</code>
            </p>
            <CodeForm
              label="Codul din aplicație"
              busy={action.busy}
              onConfirm={(code) =>
                void run(async () => {
                  showCodes(await security.confirmAuthenticator(setup.id, code));
                  setSetup(null);
                }, "Aplicația a fost adăugată. Celelalte sesiuni au fost închise.")
              }
              onCancel={() =>
                void run(async () => {
                  await security.removeAuthenticator(setup.id);
                  setSetup(null);
                }, "Configurarea a fost anulată.")
              }
            />
          </div>
        ) : (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const label = String(new FormData(form).get("label") ?? "").trim();
              void run(async () => {
                setSetup(await security.startAuthenticator(label));
                form.reset();
              }, "Scanează codul, apoi confirmă.");
            }}
          >
            <Field label="Numele aplicației sau al dispozitivului">
              <input name="label" required maxLength={60} placeholder="Telefonul principal" className="admin-input" />
            </Field>
            <button type="submit" disabled={locked || !overview.available} className="admin-secondary-button">
              Adaugă aplicația
            </button>
          </form>
        )}
      </div>

      <div className="grid gap-3">
        <h3 className={headingClass}>Coduri pe e-mail</h3>
        <p className={hintClass}>
          Stare: {emailWorks ? "activate" : overview.email.enabled ? "suspendate" : "dezactivate"} ·{" "}
          {overview.email.address ?? "contul nu are adresă de e-mail"}
        </p>
        {overview.email.needs_verification && (
          <p className="text-sm text-status-warning">
            Adresa contului s-a schimbat. Verific-o din nou pentru a primi coduri.
          </p>
        )}
        {emailPending ? (
          <CodeForm
            label="Codul primit pe e-mail"
            busy={action.busy}
            onConfirm={(code) =>
              void run(async () => {
                showCodes(await security.confirmEmail(code));
                setEmailPending(false);
              }, "Codurile pe e-mail au fost activate.")
            }
            onCancel={() => setEmailPending(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-3">
            {!emailWorks && (
              <button
                type="button"
                disabled={locked || !overview.available || !overview.email_available || !overview.email.address}
                onClick={() =>
                  void run(async () => {
                    await security.startEmail();
                    setEmailPending(true);
                  }, "Am trimis un cod pe adresa contului.")
                }
                className="admin-secondary-button"
              >
                Activează codurile pe e-mail
              </button>
            )}
            {overview.email.enabled && (
              <button
                type="button"
                disabled={locked || overview.authenticators.length === 0}
                onClick={() => void run(security.removeEmail, "Codurile pe e-mail au fost dezactivate.")}
                className="admin-secondary-button"
              >
                Dezactivează codurile pe e-mail
              </button>
            )}
          </div>
        )}
      </div>

      {overview.enabled && (
        <div className="grid gap-3">
          <h3 className={headingClass}>Administrare</h3>
          {overview.authenticators.length > 0 && emailWorks && (
            <Field label="Metoda preferată">
              <select
                value={overview.preferred_method ?? "totp"}
                disabled={locked}
                onChange={(event) =>
                  void run(
                    () => security.setPreferred(event.target.value as "totp" | "email"),
                    "Metoda preferată a fost salvată.",
                  )
                }
                className="admin-input"
              >
                <option value="totp">{METHOD_LABELS.totp}</option>
                <option value="email">{METHOD_LABELS.email}</option>
              </select>
            </Field>
          )}
          {usable <= 1 && (
            <p className={hintClass}>
              Ultima metodă nu poate fi eliminată singură; dezactivează autentificarea în doi pași.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={locked}
              onClick={() =>
                void run(
                  async () => showCodes(await security.regenerateCodes()),
                  "Codurile vechi au fost anulate.",
                )
              }
              className="admin-secondary-button"
            >
              Generează coduri noi
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                if (!window.confirm("Dezactivezi autentificarea în doi pași?")) return;
                void run(async () => {
                  await security.disable();
                  setCodes(null);
                }, "Autentificarea în doi pași a fost dezactivată.");
              }}
              className="admin-secondary-button"
            >
              Dezactivează autentificarea în doi pași
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-3">
        <h3 className={headingClass}>Sesiuni active</h3>
        <ul className="divide-y divide-border-subtle">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <p>
                {session.browser ?? "Browser necunoscut"} · din {formatDate(session.created_at)}
                {session.current && <strong> · sesiunea aceasta</strong>}
              </p>
              {!session.current && (
                <button
                  type="button"
                  disabled={action.busy}
                  onClick={() =>
                    void run(() => security.revokeSession(session.id), "Sesiunea a fost închisă.")
                  }
                  className="admin-secondary-button"
                >
                  Închide
                </button>
              )}
            </li>
          ))}
        </ul>
        {sessions.length > 1 && (
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              void run(security.revokeOtherSessions, "Celelalte sesiuni au fost închise.")
            }
            className="admin-secondary-button justify-self-start"
          >
            Închide toate celelalte sesiuni
          </button>
        )}
      </div>

      <div className="grid gap-3">
        <h3 className={headingClass}>Activitate recentă</h3>
        <p className={hintClass}>Păstrată 180 de zile.</p>
        {events.length === 0 ? (
          <p className={hintClass}>Nicio activitate înregistrată.</p>
        ) : (
          <ul aria-label="Activitate recentă" className="divide-y divide-border-subtle">
            {events.map((event) => (
              <li key={event.id} className="py-2 text-sm">
                {eventText(event)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
