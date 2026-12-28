"use client";

import { useState, type FormEvent } from "react";

import { PrivacyNotice } from "@/components/privacy-notice";
import { submitComplaint } from "@/lib/api";

export function ComplaintForm() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage("");
    setHasError(false);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    const phone = String(formData.get("phone") ?? "").trim();
    const complaintMessage = String(formData.get("message") ?? "").trim();

    if (!name || complaintMessage.length < 3) {
      setHasError(true);
      setMessage("Completează numele și descrie sesizarea în cel puțin 3 caractere.");
      setIsSubmitting(false);
      return;
    }

    if (!email && !phone) {
      setHasError(true);
      setMessage("Completează adresa de e-mail sau numărul de telefon.");
      setIsSubmitting(false);
      return;
    }

    try {
      await submitComplaint({
        name,
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        message: complaintMessage,
      });
      form.reset();
      setMessage("Sesizarea a fost înregistrată. Adminul și BEx-ul vor fi notificați.");
    } catch (error) {
      setHasError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "A apărut o eroare. Te rugăm să încerci din nou.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-2 border-alert-red bg-alert-red/5 p-6 sm:p-8"
    >
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-alert-red">
          Sesizare · important
        </p>
        <h3 className="mt-2 font-serif text-2xl font-semibold text-brand-navy">
          Trimite o sesizare
        </h3>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          Sesizarea ta ajunge cu prioritate la Consiliul Elevilor. Biroul
          Executiv va folosi datele tale de contact pentru a lua legătura cu
          tine.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Nume
          <input
            name="name"
            type="text"
            required
            maxLength={150}
            autoComplete="name"
            placeholder="Numele tău"
            className="border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-alert-red focus:ring-2 focus:ring-alert-red/15"
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          E-mail <span className="sr-only">(sau telefon)</span>
          <input
            name="email"
            type="email"
            maxLength={255}
            autoComplete="email"
            placeholder="nume@exemplu.ro"
            className="border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-alert-red focus:ring-2 focus:ring-alert-red/15"
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
          Telefon <span className="sr-only">(sau e-mail)</span>
          <input
            name="phone"
            type="tel"
            maxLength={32}
            autoComplete="tel"
            placeholder="07xx xxx xxx"
            className="border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-alert-red focus:ring-2 focus:ring-alert-red/15"
          />
          <span className="text-xs font-normal text-text-secondary">
            Completează cel puțin o metodă de contact: e-mail sau telefon.
          </span>
        </label>
      </div>

      <label className="mt-4 grid gap-1.5 text-sm font-medium">
        Detalii sesizare
        <textarea
          name="message"
          required
          minLength={3}
          maxLength={5000}
          rows={5}
          placeholder="Descrie situația cât mai clar..."
          className="resize-y border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-alert-red focus:ring-2 focus:ring-alert-red/15"
        />
      </label>

      <PrivacyNotice />

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-2 bg-alert-red px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy disabled:cursor-wait disabled:opacity-60"
        >
          {isSubmitting ? "Se trimite..." : "Trimite sesizarea"}
          {!isSubmitting && <span aria-hidden="true">↗</span>}
        </button>
        <p
          role="status"
          aria-live="polite"
          className={`text-sm leading-5 ${hasError ? "text-alert-red" : "text-status-success"}`}
        >
          {message && (
            <span key={message} className={hasError ? undefined : "motion-fade"}>
              {message}
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
