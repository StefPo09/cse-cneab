"use client";

import { useRef, useState } from "react";

import { ApiError, confirmWithPasskey, confirmWithPassword } from "@/lib/admin-api";
import { Field } from "@/components/admin-ui";
import { passkeyErrorMessage, usePasskeySupport } from "@/lib/webauthn";

/** Runs a change and, if the API asks who you are first, answers and repeats it. */
export type ConfirmedChange = <T>(change: () => Promise<T>) => Promise<T>;

function needsConfirmation(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status === 403 &&
    error.message.startsWith("Confirmă-ți identitatea")
  );
}

export function useIdentityConfirmation() {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState("");
  const passwordInput = useRef<HTMLInputElement>(null);
  const passkeys = usePasskeySupport();

  const withConfirmation: ConfirmedChange = async (change) => {
    try {
      return await change();
    } catch (error) {
      if (!needsConfirmation(error)) throw error;
      if (!password) {
        // The field may be far above the button that was pressed.
        passwordInput.current?.focus();
        throw new Error("Completează parola ta, apoi încearcă din nou.");
      }
      await confirmWithPassword(password, code ? "totp" : undefined, code || undefined);
      return change();
    }
  };

  async function confirmByPasskey() {
    setStatus("");
    try {
      await confirmWithPasskey();
      setStatus("Identitate confirmată.");
    } catch (error) {
      setStatus(error instanceof ApiError ? error.message : passkeyErrorMessage(error));
    }
  }

  const fields = (
    <div className="mt-5 grid gap-3 border border-border-subtle p-4">
      <p className="text-sm leading-6 text-text-secondary">
        Conturile noi, parolele, rolurile, adresele de e-mail și accesul se schimbă doar după ce îți
        confirmi identitatea. Confirmarea este valabilă 10 minute.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Parola ta">
          <input
            ref={passwordInput}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="admin-input"
          />
        </Field>
        <Field label="Codul tău din aplicație (dacă folosești doi pași)">
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="admin-input"
          />
        </Field>
      </div>
      {passkeys && (
        <button
          type="button"
          onClick={() => void confirmByPasskey()}
          className="admin-secondary-button justify-self-start"
        >
          Confirmă cu passkey
        </button>
      )}
      {status && (
        <p role="status" className="text-sm text-text-secondary">
          {status}
        </p>
      )}
    </div>
  );

  return { withConfirmation, fields };
}
