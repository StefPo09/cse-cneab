"use client";

import { useState, type FormEvent } from "react";

import { changePassword } from "@/lib/admin-api";
import { Field, SectionTitle } from "@/components/admin-ui";

export function AdminPasswordForm({
  forced = false,
  onChanged,
}: {
  forced?: boolean;
  onChanged?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const newPassword = String(values.get("new_password") ?? "");
    setError("");
    setNotice("");
    if (newPassword !== String(values.get("repeat_password") ?? "")) {
      setError("Parolele noi nu coincid.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(
        String(values.get("current_password") ?? ""),
        newPassword,
      );
      form.reset();
      setNotice("Parola a fost schimbată. Celelalte sesiuni au fost închise.");
      onChanged?.();
    } catch (changeError) {
      setError(
        changeError instanceof Error
          ? changeError.message
          : "Parola nu a putut fi schimbată.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle title={forced ? "Alege o parolă nouă" : "Parola mea"} />
      {forced && (
        <p className="mt-4 text-sm leading-6 text-text-secondary">
          Parola primită este temporară. Schimb-o pentru a intra în panou.
        </p>
      )}
      <form onSubmit={handleSubmit} className="mt-5 grid max-w-md gap-4">
        <Field label={forced ? "Parola temporară" : "Parola actuală"}>
          <input
            name="current_password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            className="admin-input"
          />
        </Field>
        <Field label="Parola nouă (minimum 12 caractere)">
          <input
            name="new_password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={256}
            className="admin-input"
          />
        </Field>
        <Field label="Repetă parola nouă">
          <input
            name="repeat_password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={256}
            className="admin-input"
          />
        </Field>
        {(error || notice) && (
          <p
            role={error ? "alert" : "status"}
            className={`text-sm ${error ? "text-alert-red" : "text-status-success"}`}
          >
            {error || notice}
          </p>
        )}
        <button type="submit" disabled={busy} className="admin-primary-button">
          {busy ? "Se salvează..." : "Schimbă parola"}
        </button>
      </form>
    </>
  );
}
