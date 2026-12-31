"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { adminLogin, getCurrentUser, passkeyLogin } from "@/lib/admin-api";
import type { SecondFactor } from "@/lib/api";
import { SecondFactorForm } from "@/components/second-factor-form";
import { passkeyErrorMessage, usePasskeySupport } from "@/lib/webauthn";

function isPermanentBrowserBanError(error: unknown): error is Error {
  return (
    error instanceof Error &&
    /^Acest browser a fost blocat permanent\b/i.test(error.message)
  );
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="m4 4 16 16" />}
    </svg>
  );
}

export function AdminLoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [usingPasskey, setUsingPasskey] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [methods, setMethods] = useState<SecondFactor[] | null>(null);
  const passkeys = usePasskeySupport();
  const busy = submitting || usingPasskey;

  useEffect(() => {
    let active = true;
    getCurrentUser().catch((accessError: unknown) => {
      if (active && isPermanentBrowserBanError(accessError)) {
        router.replace("/ip-blocat");
      }
    });
    return () => {
      active = false;
    };
  }, [router]);

  function enterPanel() {
    router.replace("/admin");
    router.refresh();
  }

  function leaveIfBanned(failure: unknown) {
    if (!isPermanentBrowserBanError(failure)) return false;
    router.replace("/ip-blocat");
    router.refresh();
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setShowPassword(false);
    setError("");
    const formData = new FormData(event.currentTarget);

    try {
      const result = await adminLogin(
        String(formData.get("username") ?? "").trim(),
        String(formData.get("password") ?? ""),
      );
      if ("two_factor_required" in result) setMethods(result.methods);
      else enterPanel();
    } catch (loginError) {
      if (leaveIfBanned(loginError)) return;
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Autentificarea nu a reușit. Încearcă din nou.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasskey() {
    setUsingPasskey(true);
    setError("");
    try {
      await passkeyLogin();
      enterPanel();
    } catch (loginError) {
      if (leaveIfBanned(loginError)) return;
      setError(`${passkeyErrorMessage(loginError)} Poți intra și cu parola.`);
    } finally {
      setUsingPasskey(false);
    }
  }

  return (
    <section className="brand-card brand-card-gold w-full max-w-md bg-bg-surface p-7 sm:p-9">
      <Link
        href="/"
        className="text-sm font-semibold text-brand-emerald transition hover:text-brand-navy"
      >
        ← Înapoi la site
      </Link>
      <p className="mt-8 text-xs font-bold uppercase tracking-[0.2em] text-brand-emerald">
        Consiliul Școlar al Elevilor CNEAB · acces echipă
      </p>
      <h1 className="mt-2 font-serif text-3xl font-bold text-brand-navy">
        Autentificare
      </h1>
      <p className="mt-3 text-sm leading-6 text-text-secondary">
        Intră în panoul securizat pentru administratori și membrii BEx.
      </p>

      {methods ? (
        <SecondFactorForm
          methods={methods}
          onSignedIn={enterPanel}
          onError={leaveIfBanned}
          onRestart={(message) => {
            setMethods(null);
            setError(message);
          }}
        />
      ) : (
        <form onSubmit={handleSubmit} className="mt-7 grid gap-5">
          <label className="grid gap-1.5 text-sm font-medium text-text-primary">
            Nume de utilizator
            <input
              name="username"
              type="text"
              autoComplete="username"
              required
              maxLength={150}
              className="border border-border-subtle bg-bg-page px-3.5 py-3 outline-none transition focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
            />
          </label>
          <div className="grid gap-1.5 text-sm font-medium text-text-primary">
            <label htmlFor="login-password">Parolă</label>
            <div className="password-field flex border border-border-subtle bg-bg-page transition focus-within:border-brand-emerald">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={256}
                className="min-w-0 flex-1 bg-transparent px-3.5 py-3 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((shown) => !shown)}
                aria-label={showPassword ? "Ascunde parola" : "Arată parola"}
                aria-controls="login-password"
                className="flex cursor-pointer items-center px-3.5 text-text-secondary transition hover:text-brand-navy"
              >
                <EyeIcon crossed={showPassword} />
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm leading-6 text-alert-red">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="cursor-pointer bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition enabled:hover:bg-brand-navy enabled:hover:shadow-lg enabled:hover:shadow-brand-navy/25 motion-safe:enabled:hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? "Se verifică..." : "Intră în panou"}
          </button>
          {passkeys && (
            <button
              type="button"
              onClick={handlePasskey}
              disabled={busy}
              className="cursor-pointer border-2 border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white disabled:cursor-wait disabled:opacity-60"
            >
              {usingPasskey ? "Se așteaptă passkey-ul..." : "Autentificare cu passkey"}
            </button>
          )}
          {passkeys === false && (
            <p className="text-sm leading-6 text-text-secondary">
              Browserul tău nu acceptă passkey-uri. Folosește parola.
            </p>
          )}
          <Link
            href="/admin/parola-uitata"
            className="justify-self-center text-sm font-semibold text-brand-emerald transition hover:text-brand-navy"
          >
            Ai uitat parola?
          </Link>
        </form>
      )}
    </section>
  );
}
