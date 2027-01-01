"use client";

import { useState, type FormEvent } from "react";

import { ContactPrivacyNotice } from "@/components/privacy-notice";
import { submitContact } from "@/lib/api";

const fieldClass =
  "min-w-0 border border-border-subtle bg-bg-surface px-3.5 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15";

export function ContactForm() {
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
    const text = (field: string) => String(formData.get(field) ?? "").trim();
    const contact = {
      name: text("name"),
      email: text("email"),
      subject: text("subject"),
      message: text("message"),
    };

    // `required` lets a field of spaces through.
    if (Object.values(contact).some((value) => !value)) {
      setHasError(true);
      setMessage("Completează numele, e-mailul, subiectul și mesajul.");
      setIsSubmitting(false);
      return;
    }

    try {
      await submitContact(contact);
      form.reset();
      setMessage(
        "Mulțumim pentru contactare! Îți vom răspunde pe e-mail în cel mai scurt timp posibil.",
      );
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
      aria-labelledby="formular-de-contact"
      className="brand-card brand-card-gold mt-4 bg-brand-emerald-soft p-6 sm:p-8"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Nume
          <input name="name" required maxLength={150} autoComplete="name" className={fieldClass} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Email
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            className={fieldClass}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
          Subiect
          <input name="subject" required maxLength={150} className={fieldClass} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
          Mesaj
          <textarea
            name="message"
            required
            maxLength={5000}
            rows={6}
            className={`resize-y ${fieldClass}`}
          />
        </label>
      </div>

      <ContactPrivacyNotice />

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-2 bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy disabled:cursor-wait disabled:opacity-60"
        >
          {isSubmitting ? "Se trimite..." : "Trimite"}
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
