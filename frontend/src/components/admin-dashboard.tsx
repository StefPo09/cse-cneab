"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  deleteAdminDocument,
  adminLogout,
  deleteAdminPoll,
  createDocument,
  createEvent,
  createPoll,
  createPost,
  deleteAdminEvent,
  deleteAdminPost,
  deleteFeedback,
  getAdminDocuments,
  getAdminEvents,
  getAdminPosts,
  getAdminPolls,
  getAdminTeamMembers,
  getCurrentUser,
  getFeedback,
  getStaffNotifications,
  getTeamPresentation,
  markNotificationRead,
  updateAdminEvent,
  updateAdminPost,
  updateAdminDocument,
  updateAdminPoll,
  updateFeedback,
  updateTeamMember,
  updateTeamPresentation,
  type Event,
  type AdminDocument,
  type AdminPoll,
  type Feedback,
  type Post,
  type StaffNotification,
  type TeamMember,
  type TeamPresentation,
  type User,
  ROLE_LABELS,
} from "@/lib/api";
import { AdminAccounts } from "@/components/admin-accounts";
import { AdminBans } from "@/components/admin-bans";
import { AdminEmails } from "@/components/admin-emails";
import { AdminPasswordForm } from "@/components/admin-password-form";
import { Field, SectionTitle } from "@/components/admin-ui";

type DashboardData = {
  notifications: StaffNotification[];
  feedback: Feedback[];
  events: Event[];
  members: TeamMember[];
  presentation: TeamPresentation | null;
  posts: Post[];
  documents: AdminDocument[];
  polls: AdminPoll[];
};

const emptyData: DashboardData = {
  notifications: [],
  feedback: [],
  events: [],
  members: [],
  presentation: null,
  posts: [],
  documents: [],
  polls: [],
};

const statusLabels: Record<Feedback["status"], string> = {
  new: "Nouă",
  reviewed: "În analiză",
  resolved: "Rezolvată",
  archived: "Arhivată",
  rejected: "Nepotrivită / spam",
};

async function getDashboardFeedback(): Promise<Feedback[]> {
  const [complaints, allFeedback] = await Promise.all([
    getFeedback("sesizare"),
    getFeedback(),
  ]);
  return [
    ...complaints,
    ...allFeedback.filter((item) => item.category !== "sesizare"),
  ];
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ro-RO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getRequestError(error: unknown) {
  return error instanceof Error ? error.message : "Eroare necunoscută.";
}

function parseProfileEntries(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function toLocalDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function localDateTimeToUtc(value: string) {
  return value ? new Date(value).toISOString() : null;
}

export function AdminDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<DashboardData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    const results = await Promise.allSettled([
      getStaffNotifications(),
      getDashboardFeedback(),
      getAdminEvents(),
      getAdminTeamMembers(),
      getTeamPresentation(),
      getAdminPosts(),
      getAdminDocuments(),
      getAdminPolls(),
    ]);
    const [
      notifications,
      feedback,
      events,
      members,
      presentation,
      posts,
      documents,
      polls,
    ] = results;
    setData((current) => ({
      ...current,
      ...(notifications.status === "fulfilled"
        ? { notifications: notifications.value }
        : {}),
      ...(feedback.status === "fulfilled" ? { feedback: feedback.value } : {}),
      ...(events.status === "fulfilled" ? { events: events.value } : {}),
      ...(members.status === "fulfilled" ? { members: members.value } : {}),
      ...(presentation.status === "fulfilled"
        ? { presentation: presentation.value }
        : {}),
      ...(posts.status === "fulfilled" ? { posts: posts.value } : {}),
      ...(documents.status === "fulfilled" ? { documents: documents.value } : {}),
      ...(polls.status === "fulfilled" ? { polls: polls.value } : {}),
    }));

    const failures: string[] = [];
    if (notifications.status === "rejected") {
      failures.push(`Notificări: ${getRequestError(notifications.reason)}`);
    }
    if (feedback.status === "rejected") {
      failures.push(`Sesizări: ${getRequestError(feedback.reason)}`);
    }
    if (events.status === "rejected") {
      failures.push(`Evenimente: ${getRequestError(events.reason)}`);
    }
    if (members.status === "rejected") {
      failures.push(`Echipa: ${getRequestError(members.reason)}`);
    }
    if (presentation.status === "rejected") {
      failures.push(`Prezentare: ${getRequestError(presentation.reason)}`);
    }
    if (posts.status === "rejected") {
      failures.push(`Articole: ${getRequestError(posts.reason)}`);
    }
    if (documents.status === "rejected") {
      failures.push(`Documente: ${getRequestError(documents.reason)}`);
    }
    if (polls.status === "rejected") {
      failures.push(`Sondaje: ${getRequestError(polls.reason)}`);
    }
    setError(
      failures.length
        ? `Unele secțiuni nu au putut fi actualizate: ${failures.join("; ")}`
        : "",
    );
  }, []);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (active) router.replace("/admin/login");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!user || user.must_change_password || user.role === "user") return;
    let active = true;
    Promise.resolve()
      .then(loadData)
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Nu am putut încărca panoul.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, loadData]);

  useEffect(() => {
    if (!user || user.must_change_password || user.role === "user") return;
    let active = true;
    const notificationInterval = window.setInterval(() => {
      getStaffNotifications()
        .then((notifications) => {
          if (active) {
            setData((current) => ({ ...current, notifications }));
          }
        })
        .catch((notificationError: unknown) => {
          if (active) {
            setError(
              `Notificări: ${getRequestError(notificationError)}`,
            );
          }
        });
    }, 5000);

    const feedbackInterval = window.setInterval(() => {
      getDashboardFeedback()
        .then((feedback) => {
          if (active) setData((current) => ({ ...current, feedback }));
        })
        .catch((feedbackError: unknown) => {
          if (active) {
            setError(`Sesizări: ${getRequestError(feedbackError)}`);
          }
        });
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(notificationInterval);
      window.clearInterval(feedbackInterval);
    };
  }, [user]);

  useEffect(() => {
    if (!user || user.must_change_password || user.role === "user") return;
    let active = true;
    const interval = window.setInterval(() => {
      getAdminPolls()
        .then((polls) => {
          if (active) setData((current) => ({ ...current, polls }));
        })
        .catch((pollError: unknown) => {
          if (active) {
            setError(
              pollError instanceof Error
                ? pollError.message
                : "Nu am putut actualiza voturile sondajelor.",
            );
          }
        });
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user]);

  async function runAction(
    action: () => Promise<unknown>,
    success: string,
  ): Promise<boolean> {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await loadData();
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
  }

  async function handleLogout() {
    try {
      await adminLogout();
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? logoutError.message
          : "Sesiunea nu a putut fi închisă pe server.",
      );
      return;
    }
    router.replace("/admin/login");
    router.refresh();
  }

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg-page px-5 text-text-secondary">
        Se încarcă panoul...
      </main>
    );
  }

  if (user.must_change_password) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg-page px-5 py-10 text-text-primary">
        <div className="admin-panel w-full max-w-md p-6 sm:p-8">
          <AdminPasswordForm
            forced
            onChanged={() => {
              setLoading(user.role !== "user");
              setUser({ ...user, must_change_password: false });
            }}
          />
          <button
            type="button"
            onClick={handleLogout}
            className="mt-4 text-sm font-semibold text-brand-emerald underline underline-offset-2"
          >
            Deconectare
          </button>
          {error && (
            <p role="alert" className="mt-3 text-sm text-alert-red">
              {error}
            </p>
          )}
        </div>
      </main>
    );
  }

  // Accounts without a staff role get no staff data, only their own password.
  if (user.role === "user") {
    return (
      <main className="grid min-h-screen place-items-center bg-bg-page px-5 py-10 text-text-primary">
        <div className="admin-panel w-full max-w-md p-6 sm:p-8">
          <p className="text-sm text-text-secondary">
            {user.display_name} · {ROLE_LABELS[user.role]}
          </p>
          <p className="mb-6 mt-2 text-sm">
            Contul tău nu are acces la panoul de administrare.
          </p>
          <AdminPasswordForm />
          <button
            type="button"
            onClick={handleLogout}
            className="mt-4 text-sm font-semibold text-brand-emerald underline underline-offset-2"
          >
            Deconectare
          </button>
          {error && (
            <p role="alert" className="mt-3 text-sm text-alert-red">
              {error}
            </p>
          )}
        </div>
      </main>
    );
  }

  const isAdmin = user.role === "admin";
  const canManagePolls =
    isAdmin ||
    user.role === "president" ||
    user.role === "vice_president" ||
    user.role === "secretary";
  const canCreateEvents = isAdmin || user.role === "president" || user.role === "secretary";
  const canManagePresentation = isAdmin || user.role === "president";
  const ownMember = data.members.find((member) => member.id === user.member_id);
  const unreadCount = data.notifications.filter((item) => !item.read_at).length;
  const complaints = data.feedback.filter((item) => item.category === "sesizare");
  const ideas = data.feedback.filter((item) => item.category !== "sesizare");

  const renderFeedbackSection = (
    id: "sesizari" | "propuneri",
    title: string,
    eyebrow: string,
    entries: Feedback[],
    emptyMessage: string,
    isComplaint: boolean,
  ) => (
    <section id={id} className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle
        eyebrow={eyebrow}
        title={title}
        count={entries.filter((item) => item.status === "new").length}
      />
      {entries.length === 0 ? (
        <p className="mt-5 text-sm text-text-secondary">{emptyMessage}</p>
      ) : (
        <div className="mt-5 grid gap-4">
          {entries.map((item) => (
            <article
              key={item.id}
              className={`border bg-bg-page p-4 sm:p-5 ${
                isComplaint
                  ? "border-alert-red/40"
                  : "border-border-subtle"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p
                    className={`text-xs font-bold uppercase tracking-wide ${
                      isComplaint ? "text-alert-red" : "text-brand-emerald"
                    }`}
                  >
                    {isComplaint ? "Sesizare · importantă" : item.category}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-primary">
                    {item.message}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
                    <span>{item.name || "Mesaj anonim"}</span>
                    {item.email && (
                      <a
                        href={`mailto:${item.email}`}
                        className="underline underline-offset-2"
                      >
                        {item.email}
                      </a>
                    )}
                    {item.phone && (
                      <a
                        href={`tel:${item.phone.replace(/[^\d+]/g, "")}`}
                        className="underline underline-offset-2"
                      >
                        {item.phone}
                      </a>
                    )}
                    <time>{formatDate(item.created_at)}</time>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`feedback-${item.id}`}>
                    Statusul {isComplaint ? "sesizării" : "ideii"}
                  </label>
                  <select
                    id={`feedback-${item.id}`}
                    value={item.status}
                    disabled={busy}
                    onChange={(event) =>
                      void runAction(
                        () =>
                          updateFeedback(
                            item.id,
                            event.target.value as Feedback["status"],
                          ),
                        `Statusul ${isComplaint ? "sesizării" : "ideii"} a fost actualizat.`,
                      )
                    }
                    className="border border-border-subtle bg-bg-surface px-3 py-2 text-sm"
                  >
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm("Ștergi definitiv acest mesaj?")) {
                          void runAction(
                            () => deleteFeedback(item.id),
                            "Mesajul a fost șters.",
                          );
                        }
                      }}
                      className="px-2 py-2 text-sm font-semibold text-alert-red hover:bg-alert-red/5 disabled:opacity-50"
                    >
                      Șterge
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <header className="border-b-2 border-brand-gold bg-brand-navy px-5 py-6 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
              Consiliul Elevilor CNEAB · spațiu securizat
            </p>
            <h1 className="mt-1 font-serif text-3xl font-bold">
              Panoul de administrare
            </h1>
            <p className="mt-2 text-sm text-white/75">
              {user.display_name} · {ROLE_LABELS[user.role]}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/"
              className="border border-white/30 px-4 py-2 text-sm font-semibold transition hover:bg-white/10"
            >
              Vezi site-ul
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="bg-white px-4 py-2 text-sm font-semibold text-brand-navy transition hover:bg-brand-gold"
            >
              Deconectare
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-8 lg:grid-cols-[220px_1fr] lg:py-10">
        <aside className="admin-panel h-fit p-4 lg:sticky lg:top-5">
          <p className="px-3 pb-3 text-xs font-bold uppercase tracking-[0.15em] text-text-secondary">
            Navigare
          </p>
          <nav className="grid gap-1 text-sm font-semibold">
            <a className="admin-nav-link" href="#notificari">
              Notificări
              {unreadCount > 0 && (
                <span className="ml-2 rounded-full bg-brand-emerald px-2 py-0.5 text-xs text-white">
                  {unreadCount}
                </span>
              )}
            </a>
            <a className="admin-nav-link" href="#sesizari">
              Sesizări
            </a>
            <a className="admin-nav-link" href="#propuneri">
              Cutia cu idei
            </a>
            {canCreateEvents && (
              <a className="admin-nav-link" href="#evenimente">
                Evenimente
              </a>
            )}
            {ownMember && (
              <a className="admin-nav-link" href="#profil">
                Profilul meu
              </a>
            )}
            {canManagePresentation && (
              <a className="admin-nav-link" href="#echipa">
                Prezentarea BEx
              </a>
            )}
            {isAdmin && (
              <a className="admin-nav-link" href="#continut">
                Conținut site
              </a>
            )}
            {canManagePolls && !isAdmin && (
              <a className="admin-nav-link" href="#continut">
                Sondaje
              </a>
            )}
            {isAdmin && (
              <>
                <a className="admin-nav-link" href="#conturi">
                  Conturi
                </a>
                <a className="admin-nav-link" href="#browsere-blocate">
                  Browsere blocate
                </a>
                <a className="admin-nav-link" href="#emailuri">
                  E-mailuri
                </a>
              </>
            )}
            <a className="admin-nav-link" href="#parola">
              Parola mea
            </a>
          </nav>
        </aside>

        <div className="min-w-0 space-y-8">
          {(error || notice) && (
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
          )}

          <section
            id="notificari"
            className="admin-panel scroll-mt-6 p-5 sm:p-7"
          >
            <SectionTitle
              eyebrow="Activitatea echipei"
              title="Notificări"
              count={unreadCount}
            />
            {data.notifications.length === 0 ? (
              <p className="mt-5 text-sm text-text-secondary">
                Nu ai notificări momentan.
              </p>
            ) : (
              <div className="mt-5 divide-y divide-border-subtle">
                {data.notifications.map((notification) => (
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
                        {notification.href ? (
                          <Link
                            href={notification.href}
                            className="transition hover:underline"
                          >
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
                          void runAction(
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

          {renderFeedbackSection(
            "sesizari",
            "Sesizări",
            "Necesită atenție",
            complaints,
            "Nu există sesizări momentan.",
            true,
          )}
          {renderFeedbackSection(
            "propuneri",
            "Cutia cu idei",
            "Idei și propuneri",
            ideas,
            "Cutia cu idei este goală momentan.",
            false,
          )}

          {canCreateEvents && (
            <section
              id="evenimente"
              className="admin-panel scroll-mt-6 p-5 sm:p-7"
            >
              <SectionTitle eyebrow="Calendar CȘE" title="Evenimente" />
              <form
                className="mt-5 grid gap-4 sm:grid-cols-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const values = new FormData(form);
                  const title = String(values.get("title") ?? "").trim();
                  const saved = await runAction(
                    () =>
                      createEvent({
                        title,
                        slug: slugify(title),
                        description: String(values.get("description") ?? "").trim(),
                        location: String(values.get("location") ?? "").trim() || null,
                        starts_at: String(values.get("starts_at") ?? ""),
                        ends_at: String(values.get("ends_at") ?? "") || null,
                        status: String(values.get("status") ?? "published") as EventInputStatus,
                      }),
                    "Evenimentul a fost adăugat și echipa a fost notificată.",
                  );
                  if (saved) form.reset();
                }}
              >
                <Field label="Titlul evenimentului">
                  <input name="title" required maxLength={200} className="admin-input" />
                </Field>
                <Field label="Locație">
                  <input name="location" maxLength={200} className="admin-input" />
                </Field>
                <Field label="Începe la">
                  <input
                    name="starts_at"
                    type="datetime-local"
                    required
                    className="admin-input"
                  />
                </Field>
                <Field label="Se încheie la (opțional)">
                  <input
                    name="ends_at"
                    type="datetime-local"
                    className="admin-input"
                  />
                </Field>
                <Field label="Descriere" full>
                  <textarea
                    name="description"
                    required
                    rows={4}
                    className="admin-input resize-y"
                  />
                </Field>
                {isAdmin && (
                  <Field label="Publicare">
                    <select name="status" className="admin-input">
                      <option value="published">Publicat</option>
                      <option value="draft">Ciornă</option>
                    </select>
                  </Field>
                )}
                <div className="sm:col-span-2">
                  <button disabled={busy} className="admin-primary-button">
                    Adaugă eveniment
                  </button>
                </div>
              </form>

              <div className="mt-8 grid gap-3">
                <h3 className="font-semibold text-brand-navy">Evenimente existente</h3>
                {data.events.length === 0 ? (
                  <p className="text-sm text-text-secondary">Nu există evenimente publicate.</p>
                ) : (
                  data.events.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 border border-border-subtle px-4 py-3"
                    >
                      <div>
                        <p className="font-semibold text-brand-navy">{item.title}</p>
                        <p className="mt-1 text-xs text-text-secondary">
                          {formatDate(item.starts_at)}
                          {item.status ? ` · ${item.status}` : ""}
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-3">
                          <label className="sr-only" htmlFor={`event-${item.id}`}>
                            Statusul evenimentului
                          </label>
                          <select
                            id={`event-${item.id}`}
                            value={item.status ?? "published"}
                            disabled={busy}
                            onChange={(event) =>
                              void runAction(
                                () =>
                                  updateAdminEvent(item.id, {
                                    status: event.target.value as EventInputStatus,
                                  }),
                                "Statusul evenimentului a fost schimbat.",
                              )
                            }
                            className="border border-border-subtle bg-bg-surface px-2 py-2 text-sm"
                          >
                            <option value="published">Publicat</option>
                            <option value="draft">Ciornă</option>
                            <option value="cancelled">Anulat</option>
                            <option value="archived">Arhivat</option>
                          </select>
                          <details className="motion-disclosure relative text-xs open:z-20">
                            <summary className="cursor-pointer font-semibold text-brand-emerald">
                              Editează
                            </summary>
                            <form
                              className="absolute right-0 z-10 mt-2 grid w-[min(90vw,32rem)] gap-3 border border-border-subtle bg-bg-surface p-4 text-left shadow-lg"
                              onSubmit={async (event) => {
                                event.preventDefault();
                                const values = new FormData(event.currentTarget);
                                await runAction(
                                  () =>
                                    updateAdminEvent(item.id, {
                                      title: String(values.get("title") ?? ""),
                                      description: String(values.get("description") ?? ""),
                                      location: String(values.get("location") ?? "") || null,
                                      starts_at: String(values.get("starts_at") ?? ""),
                                      ends_at: String(values.get("ends_at") ?? "") || null,
                                    }),
                                  "Evenimentul a fost actualizat.",
                                );
                              }}
                            >
                              <Field label="Titlu">
                                <input
                                  name="title"
                                  defaultValue={item.title}
                                  required
                                  className="admin-input"
                                />
                              </Field>
                              <Field label="Locație">
                                <input
                                  name="location"
                                  defaultValue={item.location ?? ""}
                                  className="admin-input"
                                />
                              </Field>
                              <Field label="Începe la">
                                <input
                                  name="starts_at"
                                  type="datetime-local"
                                  defaultValue={toLocalDateTime(item.starts_at)}
                                  required
                                  className="admin-input"
                                />
                              </Field>
                              <Field label="Se încheie la">
                                <input
                                  name="ends_at"
                                  type="datetime-local"
                                  defaultValue={
                                    item.ends_at
                                      ? toLocalDateTime(item.ends_at)
                                      : ""
                                  }
                                  className="admin-input"
                                />
                              </Field>
                              <Field label="Descriere">
                                <textarea
                                  name="description"
                                  defaultValue={item.description}
                                  rows={4}
                                  required
                                  className="admin-input resize-y"
                                />
                              </Field>
                              <button disabled={busy} className="admin-secondary-button w-fit">
                                Salvează
                              </button>
                            </form>
                          </details>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (window.confirm("Ștergi acest eveniment?")) {
                                void runAction(
                                  () => deleteAdminEvent(item.id),
                                  "Evenimentul a fost șters.",
                                );
                              }
                            }}
                            className="text-sm font-semibold text-alert-red hover:underline disabled:opacity-50"
                          >
                            Șterge
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {ownMember && (
            <section
              id="profil"
              className="admin-panel scroll-mt-6 p-5 sm:p-7"
            >
              <SectionTitle eyebrow={ownMember.position} title="Profilul meu" />
              <p className="mt-2 text-sm text-text-secondary">
                Poți edita doar profilul tău. Detaliile de contact sunt
                publicate pe site numai dacă le completezi.
              </p>
              <form
                className="mt-5 grid gap-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  await runAction(
                    () =>
                      updateTeamMember(ownMember.id, {
                        bio: String(values.get("bio") ?? ""),
                        responsibilities: parseProfileEntries(
                          values.get("responsibilities"),
                        ),
                        projects: parseProfileEntries(values.get("projects")),
                        achievements: parseProfileEntries(
                          values.get("achievements"),
                        ),
                        contact_email:
                          String(values.get("contact_email") ?? "").trim() ||
                          null,
                        contact_url:
                          String(values.get("contact_url") ?? "").trim() || null,
                      }),
                    "Profilul a fost actualizat.",
                  );
                }}
              >
                <Field label="Biografie">
                  <textarea
                    name="bio"
                    defaultValue={ownMember.bio ?? ""}
                    maxLength={5000}
                    rows={6}
                    className="admin-input resize-y"
                    placeholder="Scrie câteva cuvinte despre tine și activitatea ta în BEx..."
                  />
                </Field>
                <Field label="Responsabilități (una pe rând)">
                  <textarea
                    name="responsibilities"
                    defaultValue={ownMember.responsibilities?.join("\n") ?? ""}
                    maxLength={4000}
                    rows={3}
                    className="admin-input resize-y"
                  />
                </Field>
                <Field label="Proiecte (unul pe rând)">
                  <textarea
                    name="projects"
                    defaultValue={ownMember.projects?.join("\n") ?? ""}
                    maxLength={4000}
                    rows={3}
                    className="admin-input resize-y"
                  />
                </Field>
                <Field label="Realizări (una pe rând)">
                  <textarea
                    name="achievements"
                    defaultValue={ownMember.achievements?.join("\n") ?? ""}
                    maxLength={4000}
                    rows={3}
                    className="admin-input resize-y"
                  />
                </Field>
                <Field label="E-mail public (opțional)">
                  <input
                    name="contact_email"
                    type="email"
                    maxLength={254}
                    defaultValue={ownMember.contact_email ?? ""}
                    className="admin-input"
                  />
                </Field>
                <Field label="Link de contact public (HTTPS, opțional)">
                  <input
                    name="contact_url"
                    type="url"
                    pattern="https://.+"
                    title="Introdu un link HTTPS."
                    maxLength={500}
                    defaultValue={ownMember.contact_url ?? ""}
                    className="admin-input"
                    placeholder="https://..."
                  />
                </Field>
                <button disabled={busy} className="admin-primary-button w-fit">
                  Salvează profilul
                </button>
              </form>
            </section>
          )}

          {canManagePresentation && (
            <section
              id="echipa"
              className="admin-panel scroll-mt-6 p-5 sm:p-7"
            >
              <SectionTitle
                eyebrow={isAdmin ? "Administrator / președinte" : "Președinte"}
                title="Prezentarea BEx"
              />
              {data.presentation && (
                <form
                  className="mt-5 grid gap-4"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const values = new FormData(event.currentTarget);
                    await runAction(
                      () =>
                        updateTeamPresentation({
                          title: String(values.get("title") ?? ""),
                          description: String(values.get("description") ?? ""),
                        }),
                      "Prezentarea BEx a fost actualizată.",
                    );
                  }}
                >
                  <Field label="Titlul secțiunii">
                    <input
                      name="title"
                      defaultValue={data.presentation.title}
                      required
                      maxLength={200}
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Text introductiv">
                    <textarea
                      name="description"
                      defaultValue={data.presentation.description}
                      required
                      maxLength={5000}
                      rows={5}
                      className="admin-input resize-y"
                    />
                  </Field>
                  <button disabled={busy} className="admin-primary-button w-fit">
                    Salvează prezentarea
                  </button>
                </form>
              )}
              <div className="mt-8 grid gap-4">
                <h3 className="font-semibold text-brand-navy">
                  Ordine, funcții și fotografii
                </h3>
                {data.members.map((member) => (
                  <TeamMemberEditor
                    key={member.id}
                    member={member}
                    allowBio={isAdmin}
                    isAdmin={isAdmin}
                    busy={busy}
                    onSave={(updates) =>
                      runAction(
                        () => updateTeamMember(member.id, updates),
                        `Datele lui ${member.name} au fost actualizate.`,
                      )
                    }
                  />
                ))}
              </div>
            </section>
          )}

          {canManagePolls && (
            <AdminContentSection
              busy={busy}
              posts={data.posts}
              documents={data.documents}
              polls={data.polls}
              isAdmin={isAdmin}
              onAction={runAction}
            />
          )}

          {isAdmin && (
            <>
              <AdminAccounts members={data.members} currentUsername={user.username} />
              <AdminBans />
              <AdminEmails />
            </>
          )}

          <section id="parola" className="admin-panel scroll-mt-6 p-5 sm:p-7">
            <AdminPasswordForm />
          </section>
        </div>
      </div>
    </main>
  );
}

type EventInputStatus = "draft" | "published" | "cancelled" | "archived";

function TeamMemberEditor({
  member,
  allowBio,
  isAdmin,
  busy,
  onSave,
}: {
  member: TeamMember;
  allowBio: boolean;
  isAdmin: boolean;
  busy: boolean;
  onSave: (
    updates: Partial<
      Pick<
        TeamMember,
        | "name"
        | "bio"
        | "responsibilities"
        | "projects"
        | "achievements"
        | "contact_email"
        | "contact_url"
        | "position"
        | "photo_url"
        | "display_order"
        | "is_active"
      >
    >,
  ) => Promise<boolean>;
}) {
  return (
    <form
      className="grid gap-3 border border-brand-gold/30 bg-brand-gold-soft p-4 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        await onSave({
          ...(isAdmin ? { name: String(values.get("name") ?? "") } : {}),
          position: String(values.get("position") ?? ""),
          photo_url: String(values.get("photo_url") ?? "") || null,
          display_order: Number(values.get("display_order") ?? 0),
          ...(allowBio ? { bio: String(values.get("bio") ?? "") || null } : {}),
          ...(allowBio
            ? {
                responsibilities: parseProfileEntries(
                  values.get("responsibilities"),
                ),
                projects: parseProfileEntries(values.get("projects")),
                achievements: parseProfileEntries(values.get("achievements")),
                contact_email:
                  String(values.get("contact_email") ?? "").trim() || null,
                contact_url:
                  String(values.get("contact_url") ?? "").trim() || null,
              }
            : {}),
          ...(isAdmin ? { is_active: values.get("is_active") === "on" } : {}),
        });
      }}
    >
      {isAdmin ? (
        <Field label="Nume" full>
          <input
            name="name"
            defaultValue={member.name}
            required
            className="admin-input"
          />
        </Field>
      ) : (
        <p className="font-semibold text-brand-navy sm:col-span-2">{member.name}</p>
      )}
      <Field label="Funcție">
        <input
          name="position"
          defaultValue={member.position}
          required
          className="admin-input"
        />
      </Field>
      <Field label="Ordine de afișare">
        <input
          name="display_order"
          type="number"
          defaultValue={member.display_order}
          required
          className="admin-input"
        />
      </Field>
      <Field label="Adresa fotografiei" full>
        <input
          name="photo_url"
          type="url"
          defaultValue={member.photo_url ?? ""}
          className="admin-input"
          placeholder="https://..."
        />
      </Field>
      {allowBio && (
        <>
          <Field label="Biografie" full>
            <textarea
              name="bio"
              defaultValue={member.bio ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Responsabilități (una pe rând)" full>
            <textarea
              name="responsibilities"
              defaultValue={member.responsibilities?.join("\n") ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Proiecte (unul pe rând)">
            <textarea
              name="projects"
              defaultValue={member.projects?.join("\n") ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Realizări (una pe rând)">
            <textarea
              name="achievements"
              defaultValue={member.achievements?.join("\n") ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="E-mail public (opțional)">
            <input
              name="contact_email"
              type="email"
              maxLength={254}
              defaultValue={member.contact_email ?? ""}
              className="admin-input"
            />
          </Field>
          <Field label="Link de contact public (HTTPS, opțional)" full>
            <input
              name="contact_url"
              type="url"
              pattern="https://.+"
              title="Introdu un link HTTPS."
              maxLength={500}
              defaultValue={member.contact_url ?? ""}
              className="admin-input"
              placeholder="https://..."
            />
          </Field>
        </>
      )}
      {isAdmin && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            name="is_active"
            type="checkbox"
            defaultChecked={member.is_active}
          />
          Membru activ
        </label>
      )}
      <button disabled={busy} className="admin-secondary-button w-fit">
        Salvează
      </button>
    </form>
  );
}

function AdminContentSection({
  busy,
  posts,
  documents,
  polls,
  isAdmin,
  onAction,
}: {
  busy: boolean;
  posts: Post[];
  documents: AdminDocument[];
  polls: AdminPoll[];
  isAdmin: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  return (
    <section
      id="continut"
      className="admin-panel scroll-mt-6 p-5 sm:p-7"
    >
      <SectionTitle
        eyebrow={isAdmin ? "Administrator" : "Biroul Executiv"}
        title={isAdmin ? "Conținut site" : "Sondaje"}
        count={
          !isAdmin
            ? polls.filter((poll) => poll.status === "open").length
            : undefined
        }
      />
      <div className="mt-6 grid gap-8">
        {isAdmin && (
          <>
        <div>
          <h3 className="font-semibold text-brand-navy">Noutăți și rezultate</h3>
          <form
            className="mt-4 grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const title = String(values.get("title") ?? "").trim();
              const saved = await onAction(
                () =>
                  createPost({
                    title,
                    slug: slugify(title),
                    excerpt: String(values.get("excerpt") ?? "").trim() || null,
                    content: String(values.get("content") ?? "").trim(),
                    cover_image_url:
                      String(values.get("cover_image_url") ?? "").trim() ||
                      null,
                    post_type: String(
                      values.get("post_type") ?? "news",
                    ) as Post["post_type"],
                    status: String(values.get("status") ?? "draft") as Post["status"],
                    published_at:
                      values.get("status") === "published"
                        ? new Date().toISOString()
                        : null,
                  }),
                values.get("post_type") === "impact"
                  ? "Rezultatul a fost salvat."
                  : "Articolul a fost salvat.",
              );
              if (saved) form.reset();
            }}
          >
            <Field label="Titlu">
              <input name="title" required maxLength={200} className="admin-input" />
            </Field>
            <Field label="Rezumat (opțional)">
              <input name="excerpt" maxLength={500} className="admin-input" />
            </Field>
            <Field label="Link imagine (opțional)">
              <input
                name="cover_image_url"
                type="url"
                maxLength={500}
                className="admin-input"
              />
            </Field>
            <Field label="Conținut">
              <textarea name="content" required rows={4} className="admin-input resize-y" />
            </Field>
            <Field label="Tip conținut">
              <select name="post_type" className="admin-input">
                <option value="news">Noutate</option>
                <option value="impact">Rezultat CȘE</option>
              </select>
            </Field>
            <Field label="Publicare">
              <select name="status" className="admin-input">
                <option value="draft">Ciornă</option>
                <option value="published">Publicat</option>
              </select>
            </Field>
            <button disabled={busy} className="admin-primary-button w-fit">
              Salvează conținutul
            </button>
          </form>
          <div className="mt-4 grid gap-2">
            {posts.map((post) => (
              <div
                key={post.id}
                className="flex flex-wrap items-center justify-between gap-2 border border-border-subtle px-3 py-2"
              >
                <span className="text-sm font-medium">{post.title}</span>
                <span className="text-xs text-brand-emerald">
                  {post.post_type === "impact" ? "Rezultat" : "Noutate"}
                </span>
                {post.status && (
                  <span className="text-xs text-text-secondary">{post.status}</span>
                )}
                <details className="motion-disclosure text-xs">
                  <summary className="cursor-pointer font-semibold text-brand-emerald">
                    Editează
                  </summary>
                  <form
                    className="mt-3 grid min-w-64 gap-3 sm:min-w-96"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const values = new FormData(form);
                      const status = String(
                        values.get("status") ?? "draft",
                      ) as Post["status"];
                      await onAction(
                        () =>
                          updateAdminPost(post.id, {
                            title: String(values.get("title") ?? ""),
                            excerpt: String(values.get("excerpt") ?? "") || null,
                            content: String(values.get("content") ?? ""),
                            cover_image_url:
                              String(values.get("cover_image_url") ?? "") ||
                              null,
                            post_type: String(
                              values.get("post_type") ?? "news",
                            ) as Post["post_type"],
                            status,
                            published_at:
                              status === "published"
                                ? post.published_at ?? new Date().toISOString()
                                : post.published_at,
                          }),
                        "Articolul a fost actualizat.",
                      );
                    }}
                  >
                    <input
                      name="title"
                      defaultValue={post.title}
                      required
                      className="admin-input"
                    />
                    <input
                      name="excerpt"
                      defaultValue={post.excerpt ?? ""}
                      className="admin-input"
                    />
                    <input
                      name="cover_image_url"
                      type="url"
                      defaultValue={post.cover_image_url ?? ""}
                      className="admin-input"
                      placeholder="Link imagine (opțional)"
                    />
                    <textarea
                      name="content"
                      defaultValue={post.content ?? ""}
                      required
                      rows={4}
                      className="admin-input resize-y"
                    />
                    <select
                      name="post_type"
                      defaultValue={post.post_type}
                      className="admin-input"
                    >
                      <option value="news">Noutate</option>
                      <option value="impact">Rezultat CȘE</option>
                    </select>
                    <select
                      name="status"
                      defaultValue={post.status ?? "draft"}
                      className="admin-input"
                    >
                      <option value="draft">Ciornă</option>
                      <option value="published">Publicat</option>
                      <option value="archived">Arhivat</option>
                    </select>
                    <button disabled={busy} className="admin-secondary-button w-fit">
                      Salvează modificările
                    </button>
                  </form>
                </details>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Ștergi acest articol?")) {
                      void onAction(
                        () => deleteAdminPost(post.id),
                        "Articolul a fost șters.",
                      );
                    }
                  }}
                  className="text-xs font-semibold text-alert-red hover:underline"
                >
                  Șterge
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-border-subtle pt-6">
          <h3 className="font-semibold text-brand-navy">Documente</h3>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const fileUrl = String(values.get("file_url") ?? "").trim();
              const saved = await onAction(
                () =>
                  createDocument({
                    title: String(values.get("title") ?? "").trim(),
                    category: String(values.get("category") ?? "").trim(),
                    file_url: fileUrl,
                    file_name: fileUrl.split("/").pop() ?? null,
                    description: String(values.get("description") ?? "").trim() || null,
                    is_public: values.get("is_public") === "on",
                  }),
                "Documentul a fost adăugat.",
              );
              if (saved) form.reset();
            }}
          >
            <Field label="Titlu">
              <input name="title" required maxLength={200} className="admin-input" />
            </Field>
            <Field label="Categorie">
              <input name="category" required maxLength={100} className="admin-input" />
            </Field>
            <Field label="Link fișier" full>
              <input name="file_url" type="url" required className="admin-input" />
            </Field>
            <Field label="Descriere" full>
              <textarea name="description" rows={2} className="admin-input resize-y" />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input name="is_public" type="checkbox" defaultChecked />
              Document public
            </label>
            <button disabled={busy} className="admin-primary-button w-fit">
              Adaugă document
            </button>
          </form>
          <div className="mt-4 grid gap-2">
            {documents.map((document) => (
              <details
                key={document.id}
                className="motion-disclosure border border-border-subtle px-3 py-3"
              >
                <summary className="cursor-pointer text-sm font-semibold text-brand-navy">
                  {document.title} · {document.is_public ? "public" : "privat"}
                </summary>
                <form
                  className="mt-3 grid gap-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const values = new FormData(event.currentTarget);
                    const fileUrl = String(values.get("file_url") ?? "").trim();
                    await onAction(
                      () =>
                        updateAdminDocument(document.id, {
                          title: String(values.get("title") ?? ""),
                          category: String(values.get("category") ?? ""),
                          file_url: fileUrl,
                          file_name: fileUrl.split("/").pop() ?? null,
                          description: String(values.get("description") ?? "") || null,
                          is_public: values.get("is_public") === "on",
                        }),
                      "Documentul a fost actualizat.",
                    );
                  }}
                >
                  <Field label="Titlu">
                    <input
                      name="title"
                      defaultValue={document.title}
                      required
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Categorie">
                    <input
                      name="category"
                      defaultValue={document.category}
                      required
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Link fișier">
                    <input
                      name="file_url"
                      type="url"
                      defaultValue={document.file_url}
                      required
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Descriere">
                    <textarea
                      name="description"
                      defaultValue={document.description ?? ""}
                      rows={2}
                      className="admin-input resize-y"
                    />
                  </Field>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      name="is_public"
                      type="checkbox"
                      defaultChecked={document.is_public}
                    />
                    Document public
                  </label>
                  <button disabled={busy} className="admin-secondary-button w-fit">
                    Salvează documentul
                  </button>
                </form>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Ștergi acest document?")) {
                      void onAction(
                        () => deleteAdminDocument(document.id),
                        "Documentul a fost șters.",
                      );
                    }
                  }}
                  className="mt-3 text-xs font-semibold text-alert-red hover:underline"
                >
                  Șterge documentul
                </button>
              </details>
            ))}
          </div>
        </div>

          </>
        )}
        <div className="border-t border-border-subtle pt-6">
          <h3 className="font-semibold text-brand-navy">Sondaje</h3>
          <p className="mt-2 text-sm text-text-secondary">
            Rezultatele se actualizează automat la fiecare 5 secunde.
          </p>
          {polls.length === 0 ? (
            <p className="mt-4 text-sm text-text-secondary">
              Nu există sondaje încă.
            </p>
          ) : (
            <div className="mt-4 grid gap-3">
              {polls.map((poll) => {
                const totalVotes = poll.options.reduce(
                  (sum, option) => sum + option.vote_count,
                  0,
                );
                return (
                  <article
                    key={poll.id}
                    className="border border-border-subtle px-3 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold text-brand-navy">
                        {poll.question}
                      </h4>
                      <span className="text-xs text-text-secondary">
                        {poll.status}
                      </span>
                    </div>
                    {poll.description && (
                      <p className="mt-1 text-sm text-text-secondary">
                        {poll.description}
                      </p>
                    )}
                    {poll.closes_at && (
                      <p className="mt-2 text-xs text-text-secondary">
                        Se închide la: {formatDate(poll.closes_at)}
                      </p>
                    )}
                    <ul className="mt-3 grid gap-2">
                      {poll.options.map((option) => {
                        const percentage =
                          totalVotes === 0
                            ? 0
                            : Math.round((option.vote_count / totalVotes) * 100);
                        return (
                          <li key={option.id} className="text-sm">
                            <div className="flex justify-between gap-3">
                              <span>{option.text}</span>
                              <span className="font-semibold">
                                {option.vote_count} ({percentage}%)
                              </span>
                            </div>
                            <div className="mt-1 h-2 bg-bg-page">
                              <div
                                className="poll-bar h-full bg-brand-navy"
                                style={{ transform: `scaleX(${percentage / 100})` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-2 text-xs text-text-secondary">
                      Total voturi: {totalVotes}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
          <form
            className="mt-4 grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const saved = await onAction(
                () =>
                  createPoll({
                    question: String(values.get("question") ?? "").trim(),
                    description:
                      String(values.get("description") ?? "").trim() || null,
                    options: String(values.get("options") ?? "")
                      .split("\n")
                      .map((text) => text.trim())
                      .filter(Boolean)
                      .map((text) => ({ text })),
                    status: values.get("is_open") === "on" ? "open" : "draft",
                    opens_at: localDateTimeToUtc(
                      String(values.get("opens_at") ?? ""),
                    ),
                    closes_at: localDateTimeToUtc(
                      String(values.get("closes_at") ?? ""),
                    ),
                  }),
                "Sondajul a fost creat.",
              );
              if (saved) form.reset();
            }}
          >
            <Field label="Întrebare">
              <input name="question" required maxLength={300} className="admin-input" />
            </Field>
            <Field label="Descriere (opțional)">
              <textarea name="description" rows={2} className="admin-input resize-y" />
            </Field>
            <Field label="Opțiuni (una pe rând, minimum două)">
              <textarea name="options" required rows={4} className="admin-input resize-y" />
            </Field>
            <Field label="Deschide la (opțional)">
              <input name="opens_at" type="datetime-local" className="admin-input" />
            </Field>
            <Field label="Data și ora închiderii (opțional)">
              <input name="closes_at" type="datetime-local" className="admin-input" />
            </Field>
            <p className="text-xs text-text-secondary">
              După această oră, sondajul nu va mai accepta voturi. Dacă lași
              câmpul necompletat, închiderea trebuie făcută manual.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input name="is_open" type="checkbox" />
              Deschide sondajul imediat
            </label>
            <button disabled={busy} className="admin-primary-button w-fit">
              Creează sondajul
            </button>
          </form>
          <div className="mt-4 grid gap-2">
            {isAdmin && polls.map((poll) => (
              <details
                key={poll.id}
                className="motion-disclosure border border-border-subtle px-3 py-3"
              >
                <summary className="cursor-pointer text-sm font-semibold text-brand-navy">
                  {poll.question} · {poll.status}
                </summary>
                <form
                  className="mt-3 grid gap-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const values = new FormData(event.currentTarget);
                    await onAction(
                      () =>
                        updateAdminPoll(poll.id, {
                          question: String(values.get("question") ?? ""),
                          description:
                            String(values.get("description") ?? "") || null,
                          status: String(values.get("status") ?? "draft") as AdminPoll["status"],
                          opens_at: localDateTimeToUtc(
                            String(values.get("opens_at") ?? ""),
                          ),
                          closes_at: localDateTimeToUtc(
                            String(values.get("closes_at") ?? ""),
                          ),
                        }),
                      "Sondajul a fost actualizat.",
                    );
                  }}
                >
                  <Field label="Întrebare">
                    <input
                      name="question"
                      defaultValue={poll.question}
                      required
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Descriere">
                    <textarea
                      name="description"
                      defaultValue={poll.description ?? ""}
                      rows={2}
                      className="admin-input resize-y"
                    />
                  </Field>
                  <Field label="Status">
                    <select
                      name="status"
                      defaultValue={poll.status}
                      className="admin-input"
                    >
                      <option value="draft">Ciornă</option>
                      <option value="open">Deschis</option>
                      <option value="closed">Închis</option>
                      <option value="archived">Arhivat</option>
                    </select>
                  </Field>
                  <Field label="Deschide la (opțional)">
                    <input
                      name="opens_at"
                      type="datetime-local"
                      defaultValue={toLocalDateTime(poll.opens_at ?? "")}
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Data și ora închiderii (opțional)">
                    <input
                      name="closes_at"
                      type="datetime-local"
                      defaultValue={toLocalDateTime(poll.closes_at ?? "")}
                      className="admin-input"
                    />
                  </Field>
                  <p className="text-xs text-text-secondary">
                    Opțiuni și voturi:{" "}
                    {poll.options
                      .map((option) => `${option.text} (${option.vote_count})`)
                      .join(" · ")}
                  </p>
                  <button disabled={busy} className="admin-secondary-button w-fit">
                    Salvează sondajul
                  </button>
                </form>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Ștergi acest sondaj și voturile asociate?")) {
                      void onAction(
                        () => deleteAdminPoll(poll.id),
                        "Sondajul a fost șters.",
                      );
                    }
                  }}
                  className="mt-3 text-xs font-semibold text-alert-red hover:underline"
                >
                  Șterge sondajul
                </button>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
