"use client";

import { useContext, useState, type FormEvent } from "react";

import {
  createAccount,
  getAccounts,
  getAdminTeamMembers,
  removeAccountPasskeys,
  resetAccountPassword,
  ROLE_LABELS,
  updateAccount,
} from "@/lib/admin-api";
import type { User } from "@/lib/api";
import { Field, SectionTitle } from "@/components/admin-ui";
import { AdminPanelContext } from "@/components/admin-shared";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { AdminTwoFactorRecovery } from "@/components/admin-two-factor-recovery";
import { useIdentityConfirmation } from "@/components/admin-identity-confirmation";
import { useResource } from "@/lib/use-resource";

// The API keeps the first account an active administrator.
const FIRST_ADMIN_ID = 1;

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Operația nu a reușit.";
}

export function AdminAccounts({ currentUsername }: { currentUsername: string }) {
  const accountList = useResource(getAccounts);
  // Only needed to offer the profiles an account can be linked to.
  const team = useResource(getAdminTeamMembers);
  const { onSaved } = useContext(AdminPanelContext);
  const accounts = accountList.data ?? [];
  const members = team.data ?? [];
  const [loggedInUsername, setLoggedInUsername] = useState(currentUsername);
  const [busy, setBusy] = useState(false);
  const identity = useIdentityConfirmation();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const shownError =
    error ||
    (accountList.data && accountList.error?.message) ||
    team.error?.message ||
    "";

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await identity.withConfirmation(action);
      await Promise.all([accountList.refresh(), onSaved()]);
      setNotice(success);
      return true;
    } catch (actionError) {
      setError(errorText(actionError));
      return false;
    } finally {
      setBusy(false);
    }
  }

  // A member can be linked to one account only.
  const freeMembers = (ownMemberId: number | null) =>
    members.filter(
      (member) =>
        member.id === ownMemberId ||
        !accounts.some((account) => account.member_id === member.id),
    );

  const memberOptions = (ownMemberId: number | null) => (
    <>
      <option value="">Fără profil</option>
      {freeMembers(ownMemberId).map((member) => (
        <option key={member.id} value={member.id}>
          {member.name}
        </option>
      ))}
    </>
  );

  const roleOptions = Object.entries(ROLE_LABELS).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const text = (name: string) => String(values.get(name) ?? "").trim();
    const saved = await run(
      () =>
        createAccount({
          username: text("username"),
          first_name: text("first_name"),
          last_name: text("last_name"),
          email: text("email") || null,
          role: text("role") as User["role"],
          member_id: Number(values.get("member_id")) || null,
          password: String(values.get("password") ?? ""),
        }),
      "Contul a fost creat. Parola se schimbă la prima autentificare.",
    );
    if (saved) form.reset();
  }

  return (
    <section id="conturi" className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle title="Conturi" />
      {(shownError || notice) && (
        <p
          role={shownError ? "alert" : "status"}
          className={`motion-fade mt-4 text-sm ${shownError ? "text-alert-red" : "text-status-success"}`}
        >
          {shownError || notice}
        </p>
      )}
      {!accountList.data &&
        (accountList.status === "error" ? (
          <LoadError
            message={accountList.error?.message ?? ""}
            onRetry={accountList.refresh}
          />
        ) : (
          <AdminListSkeleton label="Se încarcă conturile..." />
        ))}

      {identity.fields}

      <div className="mt-5 grid gap-4">
        {accounts.map((account) => (
          <article
            key={account.id}
            aria-label={`Cont ${account.username}`}
            className="grid gap-3 border border-border-subtle bg-bg-page p-4"
          >
            <p className="font-semibold text-brand-navy">
              {`${account.first_name} ${account.last_name}`.trim()}{" "}
              <span className="font-normal text-text-secondary">
                ({account.code} · {account.username})
              </span>
              {!account.is_active && (
                <span className="ml-2 text-sm text-alert-red">dezactivat</span>
              )}
              {account.must_change_password && (
                <span className="ml-2 text-sm text-status-warning">
                  parolă temporară
                </span>
              )}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Rol">
                <select
                  value={account.role}
                  disabled={busy || account.id === FIRST_ADMIN_ID}
                  onChange={(event) =>
                    void run(
                      () =>
                        updateAccount(account.id, {
                          role: event.target.value as User["role"],
                        }),
                      "Rolul a fost actualizat.",
                    )
                  }
                  className="admin-input"
                >
                  {roleOptions}
                </select>
              </Field>
              <Field label="Profil din echipă">
                <select
                  value={account.member_id ?? ""}
                  disabled={busy}
                  onChange={(event) =>
                    void run(
                      () =>
                        updateAccount(account.id, {
                          member_id: Number(event.target.value) || null,
                        }),
                      "Profilul asociat a fost actualizat.",
                    )
                  }
                  className="admin-input"
                >
                  {memberOptions(account.member_id)}
                </select>
              </Field>
            </div>
            {account.role === "vice_president" && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(account.receives_contact)}
                  disabled={busy}
                  onChange={(event) =>
                    void run(
                      () =>
                        updateAccount(account.id, {
                          receives_contact: event.target.checked,
                        }),
                      "Destinatarii mesajelor de contact au fost actualizați.",
                    )
                  }
                />
                Primește notificări pentru mesajele de contact
              </label>
            )}
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                const updatedUsername = String(values.get("username")).trim();
                const saved = await run(
                  () =>
                    updateAccount(account.id, {
                      username: updatedUsername,
                      first_name: String(values.get("first_name")).trim(),
                      last_name: String(values.get("last_name")).trim(),
                      email: String(values.get("email")).trim() || null,
                    }),
                  "Contul a fost actualizat.",
                );
                if (saved && account.username === loggedInUsername) {
                  setLoggedInUsername(updatedUsername);
                }
              }}
            >
              <Field label="Utilizator">
                <input
                  name="username"
                  defaultValue={account.username}
                  required
                  maxLength={150}
                  autoComplete="off"
                  className="admin-input"
                />
              </Field>
              <Field label="Prenume">
                <input
                  name="first_name"
                  defaultValue={account.first_name}
                  required
                  maxLength={150}
                  className="admin-input"
                />
              </Field>
              <Field label="Nume">
                <input
                  name="last_name"
                  defaultValue={account.last_name}
                  maxLength={150}
                  className="admin-input"
                />
              </Field>
              <Field label="E-mail">
                <input
                  name="email"
                  type="email"
                  defaultValue={account.email ?? ""}
                  className="admin-input"
                />
              </Field>
              <button type="submit" disabled={busy} className="admin-secondary-button">
                Salvează
              </button>
            </form>
            {account.username !== loggedInUsername && (
              <div className="flex flex-wrap items-end gap-3">
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const password = String(new FormData(form).get("password"));
                    const saved = await run(
                      () => resetAccountPassword(account.id, password),
                      "Parola temporară a fost setată.",
                    );
                    if (saved) form.reset();
                  }}
                >
                  <Field label="Parolă temporară nouă">
                    <input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={256}
                      className="admin-input"
                    />
                  </Field>
                  <button type="submit" disabled={busy} className="admin-secondary-button">
                    Resetează parola
                  </button>
                </form>
                <button
                  type="button"
                  disabled={busy || account.id === FIRST_ADMIN_ID}
                  onClick={() =>
                    void run(
                      () =>
                        updateAccount(account.id, {
                          is_active: !account.is_active,
                        }),
                      account.is_active
                        ? "Contul a fost dezactivat."
                        : "Contul a fost reactivat.",
                    )
                  }
                  className="admin-secondary-button"
                >
                  {account.is_active ? "Dezactivează" : "Reactivează"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Elimini toate passkey-urile contului ${account.username}? Verifică mai întâi identitatea persoanei.`,
                      )
                    ) {
                      void run(
                        () => removeAccountPasskeys(account.id),
                        "Passkey-urile au fost eliminate, iar sesiunile închise.",
                      );
                    }
                  }}
                  className="admin-secondary-button"
                >
                  Elimină passkey-urile
                </button>
              </div>
            )}
          </article>
        ))}
      </div>

      {accountList.data && (
        <AdminTwoFactorRecovery
          accounts={accounts}
          currentUsername={loggedInUsername}
          withConfirmation={identity.withConfirmation}
        />
      )}

      <h3 className="mt-7 font-serif text-lg font-bold text-brand-navy">
        Cont nou
      </h3>
      <form onSubmit={handleCreate} className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Prenume">
          <input name="first_name" required maxLength={150} className="admin-input" />
        </Field>
        <Field label="Nume">
          <input name="last_name" required maxLength={150} className="admin-input" />
        </Field>
        <Field label="Utilizator (opțional, se generează din nume)">
          <input name="username" maxLength={150} autoComplete="off" className="admin-input" />
        </Field>
        <Field label="Adresă de e-mail (opțional)">
          <input name="email" type="email" className="admin-input" />
        </Field>
        <Field label="Rolul contului">
          <select name="role" defaultValue="vice_president" className="admin-input">
            {roleOptions}
          </select>
        </Field>
        <Field label="Profil asociat">
          <select name="member_id" defaultValue="" className="admin-input">
            {memberOptions(null)}
          </select>
        </Field>
        <Field label="Parolă inițială (temporară)">
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={256}
            className="admin-input"
          />
        </Field>
        <button type="submit" disabled={busy} className="admin-primary-button sm:col-span-2">
          Creează contul
        </button>
      </form>
    </section>
  );
}
