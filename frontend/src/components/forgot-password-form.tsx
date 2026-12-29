"use client";

import { useState, type FormEvent } from "react";

import { requestPasswordReset } from "@/lib/admin-api";
import { buttonClass, inputClass, PasswordCard } from "@/components/password-card";

export function ForgotPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const identifier = String(new FormData(event.currentTarget).get("identifier") ?? "").trim();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice((await requestPasswordReset(identifier)).detail);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Cererea nu a reușit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PasswordCard title="Parolă uitată">
      <p className="mt-3 text-sm leading-6 text-text-secondary">
        Scrie numele de utilizator sau adresa de e-mail a contului. Linkul ajunge la
        adresa salvată în cont.
      </p>
      <form onSubmit={handleSubmit} className="mt-7 grid gap-5">
        <label className="grid gap-1.5 text-sm font-medium text-text-primary">
          Utilizator sau e-mail
          <input name="identifier" type="text" required maxLength={255} autoComplete="username" className={inputClass} />
        </label>
        {error && <p role="alert" className="text-sm leading-6 text-alert-red">{error}</p>}
        {notice && <p role="status" className="text-sm leading-6 text-status-success">{notice}</p>}
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? "Se trimite..." : "Trimite linkul"}
        </button>
      </form>
    </PasswordCard>
  );
}
