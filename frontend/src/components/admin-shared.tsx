"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type EventInputStatus = "draft" | "published" | "cancelled" | "archived";

export function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("ro-RO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function parseProfileEntries(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function toLocalDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

/**
 * A link for an edit request, left out when unchanged: the API accepts only
 * HTTPS, and an older link must not block the rest of the edit.
 */
export function changedUrl<K extends string>(
  field: K,
  value: FormDataEntryValue | null,
  current: string | null,
): Partial<Record<K, string | null>> {
  const next = String(value ?? "").trim();
  if (next === (current ?? "")) return {};
  return { [field]: next || null } as Record<K, string | null>;
}

export function localDateTimeToUtc(value: string) {
  return value ? new Date(value).toISOString() : null;
}

/** What every section needs from the panel around it. */
export const AdminPanelContext = createContext<{
  /** A change may create notifications, so the badge is updated too. */
  onSaved: () => Promise<void>;
}>({ onSaved: async () => {} });

/** Runs a change, then reloads the data of the section that made it. */
export function useAdminAction(reload: () => Promise<unknown>) {
  const { onSaved } = useContext(AdminPanelContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // `run` stays the same function, so memoised parts of a section can take it.
  const latestReload = useRef(reload);
  useLayoutEffect(() => {
    latestReload.current = reload;
  });

  const run = useCallback(
    async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await action();
        await Promise.all([latestReload.current(), onSaved()]);
        setNotice(success);
        return true;
      } catch (actionError) {
        setError(
          actionError instanceof Error
            ? actionError.message
            : "Operația nu a reușit.",
        );
        return false;
      } finally {
        setBusy(false);
      }
    },
    [onSaved],
  );

  return { busy, error, notice, run };
}

export function AdminNotice({ error, notice }: { error?: string; notice?: string }) {
  if (!error && !notice) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`admin-notice border px-4 py-3 text-sm ${
        error
          ? "border-alert-red/30 bg-alert-red-bg text-alert-red"
          : "border-status-success/30 bg-status-success-bg text-status-success"
      }`}
    >
      {error || notice}
    </p>
  );
}
