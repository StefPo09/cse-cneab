"use client";

import Link from "next/link";

import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { AdminNotice, formatDate, useAdminAction } from "@/components/admin-shared";
import { SectionTitle } from "@/components/admin-ui";
import { markNotificationRead } from "@/lib/admin-api";
import type { StaffNotification } from "@/lib/api";
import type { Resource } from "@/lib/use-resource";

// The panel loads the notifications, because its menu shows how many are unread.
const nothingElse = async () => {};

export function AdminNotifications({
  notifications,
}: {
  notifications: Resource<StaffNotification[]>;
}) {
  const { busy, error, notice, run } = useAdminAction(nothingElse);
  const unreadCount = notifications.data?.filter((item) => !item.read_at).length ?? 0;

  return (
    <div className="space-y-8">
      <AdminNotice
        error={error || (notifications.data ? notifications.error?.message : "")}
        notice={notice}
      />
      <section
        id="notificari"
        className="admin-panel scroll-mt-6 p-5 sm:p-7"
      >
        <SectionTitle
          eyebrow="Activitatea echipei"
          title="Notificări"
          count={unreadCount}
        />
        {!notifications.data ? (
          notifications.status === "error" ? (
            <LoadError message={notifications.error?.message ?? ""} onRetry={notifications.refresh} />
          ) : (
            <AdminListSkeleton label="Se încarcă notificările..." />
          )
        ) : notifications.data.length === 0 ? (
          <p className="mt-5 text-sm text-text-secondary">
            Nu ai notificări momentan.
          </p>
        ) : (
          <div className="mt-5 divide-y divide-border-subtle">
            {notifications.data.map((notification) => (
              <article
                key={notification.id}
                className={`notification-item flex flex-wrap items-start justify-between gap-4 border-l-4 py-4 pl-3 first:pt-0 last:pb-0 ${
                  notification.priority === "important"
                    ? "border-alert-red bg-alert-red/5"
                    : "border-transparent"
                } ${notification.read_at ? "opacity-70" : ""}`}
              >
                <div className="min-w-0">
                  <p
                    className={`font-semibold ${
                      notification.priority === "important"
                        ? "text-alert-red"
                        : "text-brand-navy"
                    }`}
                  >
                    {notification.href?.startsWith("/admin#") ? (
                        // A plain link: only it tells the panel the section changed.
                        <a href={notification.href} className="transition hover:underline">
                          {notification.title}
                        </a>
                      ) : notification.href ? (
                        <Link href={notification.href} className="transition hover:underline">
                          {notification.title}
                        </Link>
                      ) : (
                      notification.title
                    )}
                    {notification.priority === "important" && (
                      <span className="ml-2 rounded-sm bg-alert-red px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Importantă
                      </span>
                    )}
                    {!notification.read_at && (
                      <span className="ml-2 inline-block size-2 rounded-full bg-brand-emerald align-middle" />
                    )}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-text-secondary">
                    {notification.message}
                  </p>
                  {notification.details && (
                    <details className="motion-disclosure mt-2 text-sm">
                      <summary className="cursor-pointer font-semibold text-brand-emerald">
                        Vezi detaliile
                      </summary>
                      <p className="mt-2 whitespace-pre-wrap break-words leading-6 text-text-primary">
                        {notification.details}
                      </p>
                    </details>
                  )}
                  <time className="mt-2 block text-xs text-text-secondary">
                    {formatDate(notification.created_at)}
                  </time>
                </div>
                {!notification.read_at && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => markNotificationRead(notification.id),
                        "Notificarea a fost marcată ca citită.",
                      )
                    }
                    className="text-sm font-semibold text-brand-emerald hover:text-brand-navy disabled:opacity-50"
                  >
                    Marchează ca citită
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
