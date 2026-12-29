"use client";

import { useState } from "react";

import {
  ApiError,
  confirmWithPassword,
  decideTwoFactorRecovery,
  getTwoFactorAccounts,
  requestTwoFactorRecovery,
} from "@/lib/admin-api";
import type { Account } from "@/lib/api";
import { Field } from "@/components/admin-ui";
import { formatDate, useAdminAction } from "@/components/admin-shared";
import { LoadError } from "@/components/load-error";
import { useResource } from "@/lib/use-resource";

/** Lets an administrator remove, never read, someone's second factor. */
export function AdminTwoFactorRecovery({
  accounts,
  currentUsername,
}: {
  accounts: Account[];
  currentUsername: string;
}) {
  const list = useResource(getTwoFactorAccounts);
  const action = useAdminAction(list.refresh);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [verified, setVerified] = useState(false);

  const current = accounts.find((account) => account.username === currentUsername);
  const enrolled = accounts.filter(
    (account) => account.id !== current?.id && list.data?.enabled_user_ids.includes(account.id),
  );
  const name = (id: number | null) =>
    accounts.find((account) => account.id === id)?.username ?? "cont necunoscut";

  /** Every recovery step needs the administrator to prove who they are. */
  const confirmed = (change: () => Promise<unknown>, success: string) =>
    action.run(async () => {
      try {
        await change();
      } catch (changeError) {
        const unconfirmed =
          changeError instanceof ApiError &&
          changeError.status === 403 &&
          changeError.message.startsWith("Confirmă-ți identitatea");
        if (!unconfirmed) throw changeError;
        if (!password) throw new Error("Completează parola ta pentru a confirma identitatea.");
        await confirmWithPassword(password, code ? "totp" : undefined, code || undefined);
        await change();
      }
    }, success);

  return (
    <div className="mt-7 grid gap-4">
      <h3 className="font-serif text-lg font-bold text-brand-navy">Recuperare în doi pași</h3>
      <p className="text-sm leading-6 text-text-secondary">
        Doar după ce ai verificat personal identitatea. Se dezactivează verificarea în doi pași și se
        închid sesiunile. Pentru un administrator este nevoie de aprobarea altui administrator. Identitatea
        ta se poate confirma și din secțiunea „Securitate”.
      </p>
      {!list.data && list.status === "error" && (
        <LoadError message={list.error?.message ?? ""} onRetry={list.refresh} />
      )}
      {(action.error || action.notice) && (
        <p
          role={action.error ? "alert" : "status"}
          className={`text-sm ${action.error ? "text-alert-red" : "text-status-success"}`}
        >
          {action.error || action.notice}
        </p>
      )}
      {list.data && enrolled.length === 0 && list.data.pending.length === 0 ? (
        <p className="text-sm text-text-secondary">
          Niciun alt cont nu folosește autentificarea în doi pași.
        </p>
      ) : (
        list.data && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Parola ta">
                <input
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
            {list.data.pending.map((item) => (
              <article key={item.id} className="grid gap-2 border border-border-subtle bg-bg-page p-4 text-sm">
                <p>
                  <strong>{name(item.user_id)}</strong> · cerut de {name(item.requested_by)},{" "}
                  {formatDate(item.created_at)}
                </p>
                <p>{item.reason}</p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={action.busy || item.requested_by === current?.id || item.user_id === current?.id}
                    onClick={() =>
                      void confirmed(() => decideTwoFactorRecovery(item.id, true), "Resetare aprobată.")
                    }
                    className="admin-secondary-button"
                  >
                    Aprobă
                  </button>
                  <button
                    type="button"
                    disabled={action.busy}
                    onClick={() =>
                      void action.run(() => decideTwoFactorRecovery(item.id, false), "Cererea a fost respinsă.")
                    }
                    className="admin-secondary-button"
                  >
                    Respinge
                  </button>
                </div>
              </article>
            ))}
            {enrolled.length > 0 && (
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void confirmed(async () => {
                    const result = await requestTwoFactorRecovery(Number(userId), reason.trim());
                    setUserId("");
                    setReason("");
                    setVerified(false);
                    return result;
                  }, "Cererea a fost înregistrată.");
                }}
              >
                <Field label="Cont de recuperat">
                  <select required value={userId} onChange={(event) => setUserId(event.target.value)} className="admin-input">
                    <option value="">Alege contul</option>
                    {enrolled.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.username}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Motivul">
                  <input required minLength={10} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} className="admin-input" />
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" required checked={verified} onChange={(event) => setVerified(event.target.checked)} />
                  Am verificat identitatea persoanei
                </label>
                <button type="submit" disabled={action.busy} className="admin-secondary-button justify-self-start">
                  Resetează verificarea în doi pași
                </button>
              </form>
            )}
          </>
        )
      )}
    </div>
  );
}
