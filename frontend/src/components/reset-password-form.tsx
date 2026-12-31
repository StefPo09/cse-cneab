"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { resetPassword } from "@/lib/admin-api";
import { buttonClass, inputClass, PasswordCard } from "@/components/password-card";

export function ResetPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const password = String(values.get("new_password") ?? "");
    // The token follows "#", so it never reaches the web server.
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    setError("");
    if (!token) {
      setError("Linkul de resetare nu mai este valid. Cere unul nou.");
      return;
    }
    if (password !== String(values.get("repeat_password") ?? "")) {
      setError("Parolele noi nu coincid.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(token, password);
      window.history.replaceState(null, "", window.location.pathname);
      setDone(true);
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Parola nu a putut fi schimbată.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PasswordCard title="Parolă nouă">
      {done ? (
        <p role="status" className="mt-5 text-sm leading-6 text-status-success">
          Parola a fost schimbată.{" "}
          <Link href="/admin/login" className="font-semibold underline">
            Intră în cont
          </Link>
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-7 grid gap-5">
          {[
            ["new_password", "Parola nouă (minimum 12 caractere)"],
            ["repeat_password", "Repetă parola nouă"],
          ].map(([name, label]) => (
            <label key={name} className="grid gap-1.5 text-sm font-medium text-text-primary">
              {label}
              <input name={name} type="password" required minLength={12} maxLength={256} autoComplete="new-password" className={inputClass} />
            </label>
          ))}
          {error && (
            <p role="alert" className="text-sm leading-6 text-alert-red">
              {error}{" "}
              <Link href="/admin/parola-uitata" className="font-semibold underline">
                Cere un link nou
              </Link>
            </p>
          )}
          <button type="submit" disabled={busy} className={buttonClass}>
            {busy ? "Se salvează..." : "Salvează parola"}
          </button>
        </form>
      )}
    </PasswordCard>
  );
}
