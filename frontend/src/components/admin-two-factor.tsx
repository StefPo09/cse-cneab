"use client";

import { useState } from "react";

import { twoFactor } from "@/lib/admin-api";
import type { AuthenticatorSetup, TwoFactorStatus } from "@/lib/api";
import { formatDate } from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { METHOD_LABELS } from "@/components/second-factor-form";

const hintClass = "text-sm leading-6 text-text-secondary";
const headingClass = "font-serif text-lg font-bold text-brand-navy";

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

/** Lives inside the security section, which handles the identity confirmation. */
export function AdminTwoFactor({
  status,
  confirmed,
  busy,
  change,
}: {
  status: TwoFactorStatus;
  confirmed: boolean;
  busy: boolean;
  /** Runs a change, reports its outcome and reloads the section. */
  change: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const [setup, setSetup] = useState<AuthenticatorSetup | null>(null);
  const [emailPending, setEmailPending] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const locked = busy || !confirmed;
  const emailWorks = status.email.enabled && !status.email.needs_verification;
  // Removing the last usable method is only possible by turning everything off.
  const usable = status.authenticators.length + (emailWorks ? 1 : 0);

  const showCodes = (result: { recovery_codes: string[] | null }) => {
    if (result.recovery_codes) setCodes(result.recovery_codes);
  };

  return (
    <section className="admin-panel grid gap-7 p-5 sm:p-7">
      <div>
        <SectionTitle title="Autentificare în doi pași" />
        <p className="mt-4 text-sm font-semibold">
          Autentificare în doi pași: {status.enabled ? "activată" : "dezactivată"}
        </p>
        <p className={hintClass}>
          Este opțională și se cere la intrarea cu parolă. O aplicație de autentificare protejează
          mai bine decât codurile pe e-mail: cine îți sparge căsuța de e-mail poate citi codurile
          primite acolo.
        </p>
        <p className={hintClass}>Coduri de recuperare rămase: {status.recovery_codes_remaining}</p>
        {!confirmed && (
          <p className="mt-2 text-sm text-status-warning">
            Pentru modificări, confirmă mai întâi identitatea în secțiunea „Securitate”.
          </p>
        )}
        {!status.available && (
          <p role="alert" className="mt-2 text-sm text-alert-red">
            Autentificarea în doi pași nu este configurată pe server.
          </p>
        )}
      </div>

      {codes && <RecoveryCodes codes={codes} onClose={() => setCodes(null)} />}

      <div className="grid gap-3">
        <h3 className={headingClass}>Aplicații de autentificare</h3>
        {status.authenticators.length === 0 ? (
          <p className={hintClass}>Nicio aplicație adăugată.</p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {status.authenticators.map((item) => (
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
                    void change(() => twoFactor.removeAuthenticator(item.id), "Aplicația a fost eliminată.")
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
              busy={busy}
              onConfirm={(code) =>
                void change(async () => {
                  showCodes(await twoFactor.confirmAuthenticator(setup.id, code));
                  setSetup(null);
                }, "Aplicația a fost adăugată. Celelalte sesiuni au fost închise.")
              }
              onCancel={() =>
                void change(async () => {
                  await twoFactor.removeAuthenticator(setup.id);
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
              void change(async () => {
                setSetup(await twoFactor.startAuthenticator(label));
                form.reset();
              }, "Scanează codul, apoi confirmă.");
            }}
          >
            <Field label="Numele aplicației sau al dispozitivului">
              <input name="label" required maxLength={60} placeholder="Telefonul principal" className="admin-input" />
            </Field>
            <button type="submit" disabled={locked || !status.available} className="admin-secondary-button">
              Adaugă aplicația
            </button>
          </form>
        )}
      </div>

      <div className="grid gap-3">
        <h3 className={headingClass}>Coduri pe e-mail</h3>
        <p className={hintClass}>
          Stare: {emailWorks ? "activate" : status.email.enabled ? "suspendate" : "dezactivate"} ·{" "}
          {status.email.address ?? "contul nu are adresă de e-mail"}
        </p>
        {status.email.needs_verification && (
          <p className="text-sm text-status-warning">
            Adresa contului s-a schimbat. Verific-o din nou pentru a primi coduri.
          </p>
        )}
        {emailPending ? (
          <CodeForm
            label="Codul primit pe e-mail"
            busy={busy}
            onConfirm={(code) =>
              void change(async () => {
                showCodes(await twoFactor.confirmEmail(code));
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
                disabled={locked || !status.available || !status.email_available || !status.email.address}
                onClick={() =>
                  void change(async () => {
                    await twoFactor.startEmail();
                    setEmailPending(true);
                  }, "Am trimis un cod pe adresa contului.")
                }
                className="admin-secondary-button"
              >
                Activează codurile pe e-mail
              </button>
            )}
            {status.email.enabled && (
              <button
                type="button"
                disabled={locked || status.authenticators.length === 0}
                onClick={() => void change(twoFactor.removeEmail, "Codurile pe e-mail au fost dezactivate.")}
                className="admin-secondary-button"
              >
                Dezactivează codurile pe e-mail
              </button>
            )}
          </div>
        )}
      </div>

      {status.enabled && (
        <div className="grid gap-3">
          <h3 className={headingClass}>Administrare</h3>
          {status.authenticators.length > 0 && emailWorks && (
            <Field label="Metoda preferată">
              <select
                value={status.preferred_method ?? "totp"}
                disabled={locked}
                onChange={(event) =>
                  void change(
                    () => twoFactor.setPreferred(event.target.value as "totp" | "email"),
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
                void change(
                  async () => showCodes(await twoFactor.regenerateCodes()),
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
                void change(async () => {
                  await twoFactor.disable();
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

    </section>
  );
}
