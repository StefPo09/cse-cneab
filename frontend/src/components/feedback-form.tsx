"use client";

import { useState, type FormEvent } from "react";

import { PrivacyNotice } from "@/components/privacy-notice";
import { submitFeedback } from "@/lib/api";

export function FeedbackForm() {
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

    try {
      await submitFeedback({
        ...(name ? { name } : {}),
        ...(email ? { email } : {}),
        category: String(formData.get("category")),
        message: String(formData.get("message")).trim(),
      });
      form.reset();
      setMessage("Mulțumim! Ideea ta a fost trimisă către Consiliul Elevilor.");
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
      className="brand-card brand-card-gold bg-brand-emerald-soft p-6 sm:p-8"
    >
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
          Cutia cu idei
        </p>
        <h3 className="mt-2 font-serif text-2xl font-semibold text-brand-navy">
          Spune-ne ce ai în minte.
        </h3>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          Mesajul tău ajunge la Consiliul Elevilor. Numele și adresa de e-mail
          sunt opționale.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Nume <span className="sr-only">(opțional)</span>
          <input
            name="name"
            type="text"
            maxLength={150}
            autoComplete="name"
            placeholder="Cum te cheamă?"
            className="border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          E-mail <span className="sr-only">(opțional)</span>
          <input
            name="email"
            type="email"
            maxLength={255}
            autoComplete="email"
            placeholder="nume@exemplu.ro"
            className="border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
          />
        </label>
      </div>

      <label className="mt-4 grid gap-1.5 text-sm font-medium">
        Despre ce este ideea ta?
        <select
          name="category"
          required
          defaultValue=""
          className="border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
        >
          <option value="" disabled>
            Alege o categorie
          </option>
          <option value="activitati">Activități și evenimente</option>
          <option value="comunitate">Viața comunității școlare</option>
          <option value="propunere">O propunere pentru CȘE</option>
          <option value="altceva">Altă idee</option>
        </select>
      </label>

      <label className="mt-4 grid gap-1.5 text-sm font-medium">
        Mesajul tău
        <textarea
          name="message"
          required
          minLength={3}
          maxLength={5000}
          rows={4}
          placeholder="Povestește-ne despre ideea ta..."
          className="resize-y border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15"
        />
      </label>

      <PrivacyNotice />

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-2 rounded-sm bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy disabled:cursor-wait disabled:opacity-60"
        >
          {isSubmitting ? "Se trimite..." : "Trimite ideea"}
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
