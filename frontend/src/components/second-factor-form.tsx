"use client";

import { useEffect, useState, type FormEvent } from "react";

import { sendLoginCode, verifySecondFactor } from "@/lib/admin-api";
import type { SecondFactor } from "@/lib/api";

export const METHOD_LABELS: Record<SecondFactor, string> = {
  totp: "Aplicație de autentificare",
  email: "Cod primit pe e-mail",
  recovery: "Cod de recuperare",
};

const RESEND_SECONDS = 60;
const inputClass =
  "border border-border-subtle bg-bg-page px-3.5 py-3 outline-none transition focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15";
const linkClass =
  "justify-self-start text-sm font-semibold text-brand-emerald underline underline-offset-2 transition hover:text-brand-navy disabled:opacity-60";

export function SecondFactorForm({
  methods,
  onSignedIn,
  onError,
  onRestart,
}: {
  methods: SecondFactor[];
  onSignedIn: () => void;
  /** Returns true when the error was handled, for example by leaving the page. */
  onError: (error: unknown) => boolean;
  onRestart: (message: string) => void;
}) {
  const [method, setMethod] = useState<SecondFactor | undefined>(methods[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait === 0) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  function fail(failure: unknown) {
    if (onError(failure)) return;
    const message = failure instanceof Error ? failure.message : "Verificarea nu a reușit.";
    if (message.startsWith("Verificarea a expirat")) onRestart(message);
    else setError(message);
  }

  async function sendCode() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await sendLoginCode();
      setWait(RESEND_SECONDS);
      setNotice("Am trimis un cod pe adresa de e-mail a contului.");
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!method) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      await verifySecondFactor(method, code);
      onSignedIn();
    } catch (failure) {
      fail(failure);
      setBusy(false);
    }
  }

  return (
    <div className="mt-7 grid gap-5">
      <h2 className="font-serif text-xl font-bold text-brand-navy">Pasul al doilea</h2>
      {!method ? (
        <p role="alert" className="text-sm leading-6 text-alert-red">
          Nicio metodă de verificare nu mai este disponibilă. Contactează administratorul.
        </p>
      ) : (
        <>
          <fieldset className="grid gap-2 text-sm">
            <legend className="mb-2 font-medium">Alege cum confirmi că ești tu</legend>
            {methods.map((item) => (
              <label key={item} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="second-factor"
                  checked={item === method}
                  onChange={() => {
                    setMethod(item);
                    setError("");
                    setNotice("");
                  }}
                />
                {METHOD_LABELS[item]}
              </label>
            ))}
          </fieldset>
          {method === "email" && (
            <div className="grid gap-2">
              <p className="text-sm leading-6 text-text-secondary">
                Codurile pe e-mail protejează mai puțin decât o aplicație de autentificare.
              </p>
              <button
                type="button"
                onClick={() => void sendCode()}
                disabled={busy || wait > 0}
                className={linkClass}
              >
                {wait > 0 ? `Poți retrimite peste ${wait} s` : "Trimite codul"}
              </button>
            </div>
          )}
          <form key={method} onSubmit={handleSubmit} className="grid gap-5">
            <label className="grid gap-1.5 text-sm font-medium text-text-primary">
              {method === "recovery" ? "Cod de recuperare" : "Cod de 6 cifre"}
              <input
                name="code"
                required
                maxLength={40}
                inputMode={method === "recovery" ? "text" : "numeric"}
                autoComplete={method === "recovery" ? "off" : "one-time-code"}
                className={inputClass}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? "Se verifică..." : "Confirmă"}
            </button>
          </form>
        </>
      )}
      {notice && (
        <p role="status" className="text-sm leading-6 text-status-success">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm leading-6 text-alert-red">
          {error}
        </p>
      )}
      <button type="button" onClick={() => onRestart("")} className={linkClass}>
        Înapoi la nume și parolă
      </button>
    </div>
  );
}
