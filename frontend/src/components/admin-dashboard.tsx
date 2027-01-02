"use client";

import {
  Activity,
  Component,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  adminLogout,
  ApiError,
  getCurrentUser,
  getStaffNotifications,
  onAuthError,
  ROLE_LABELS,
} from "@/lib/admin-api";
import type { User } from "@/lib/api";
import { POLL_INTERVALS } from "@/lib/polling";
import { useResource } from "@/lib/use-resource";
import { AdminNotifications } from "@/components/admin-notifications";
import { AdminPasswordForm } from "@/components/admin-password-form";
import { AdminNotice, AdminPanelContext } from "@/components/admin-shared";
import { AdminFormSkeleton } from "@/components/skeleton";

const sectionLoading = () => (
  <div className="admin-panel p-5 sm:p-7">
    <AdminFormSkeleton label="Se încarcă secțiunea..." />
  </div>
);

// Sections are memoised: the notifications polled by the panel around them
// must not render them again. Each section is downloaded when it is first opened. The same loader runs on
// hover or focus of its menu link, which fetches the code but never the data.
const loaders = {
  feedback: () => import("@/components/admin-feedback").then((m) => m.AdminFeedback),
  events: () => import("@/components/admin-events").then((m) => m.AdminEvents),
  profile: () => import("@/components/admin-profile").then((m) => m.AdminProfile),
  team: () => import("@/components/admin-team").then((m) => m.AdminTeam),
  polls: () => import("@/components/admin-polls").then((m) => m.AdminPolls),
  content: () => import("@/components/admin-content").then((m) => m.AdminContent),
  faq: () => import("@/components/admin-faq").then((m) => m.AdminFaq),
  accounts: () => import("@/components/admin-accounts").then((m) => m.AdminAccounts),
  bans: () => import("@/components/admin-bans").then((m) => m.AdminBans),
  emails: () => import("@/components/admin-emails").then((m) => m.AdminEmails),
  monitoring: () => import("@/components/admin-monitoring").then((m) => m.AdminMonitoring),
  media: () => import("@/components/admin-library").then((m) => m.AdminMedia),
  security: () => import("@/components/admin-security").then((m) => m.AdminSecurity),
};

const AdminFeedback = memo(dynamic(loaders.feedback, { loading: sectionLoading }));
const AdminEvents = memo(dynamic(loaders.events, { loading: sectionLoading }));
const AdminProfile = memo(dynamic(loaders.profile, { loading: sectionLoading }));
const AdminTeam = memo(dynamic(loaders.team, { loading: sectionLoading }));
const AdminPolls = memo(dynamic(loaders.polls, { loading: sectionLoading }));
const AdminContent = memo(dynamic(loaders.content, { loading: sectionLoading }));
const AdminFaq = memo(dynamic(loaders.faq, { loading: sectionLoading }));
const AdminAccounts = memo(dynamic(loaders.accounts, { loading: sectionLoading }));
const AdminBans = memo(dynamic(loaders.bans, { loading: sectionLoading }));
const AdminEmails = memo(dynamic(loaders.emails, { loading: sectionLoading }));
const AdminMonitoring = memo(dynamic(loaders.monitoring, { loading: sectionLoading }));
const AdminMedia = memo(dynamic(loaders.media, { loading: sectionLoading }));
const AdminSecurity = memo(dynamic(loaders.security, { loading: sectionLoading }));

/** A section whose code cannot be downloaded, typically right after a deploy. */
class SectionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="admin-panel p-5 text-sm sm:p-7">
        <p>Secțiunea nu a putut fi încărcată.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="admin-secondary-button mt-3"
        >
          Reîncarcă pagina
        </button>
      </div>
    );
  }
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

const readHash = () => window.location.hash.slice(1);
const noHash = () => "";

export function AdminDashboard({ siteUrl }: { siteUrl: string }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  // Dropping the user unmounts the panel, so no private data is kept around.
  const leave = useCallback(() => {
    setUser(null);
    router.replace("/admin/login");
  }, [router]);

  useEffect(() => {
    let active = true;
    let checking = false;
    let signedIn = false;
    const checkSession = () => {
      if (checking) return;
      checking = true;
      getCurrentUser()
        .then((next) => {
          if (!active) return;
          signedIn = true;
          setUser((current) =>
            JSON.stringify(current) === JSON.stringify(next) ? current : next,
          );
        })
        .catch((sessionError: unknown) => {
          const refused =
            sessionError instanceof ApiError &&
            (sessionError.status === 401 || sessionError.status === 403);
          if (active && (refused || !signedIn)) leave();
        })
        .finally(() => {
          checking = false;
        });
    };
    // 401: the session is gone. 403: the role or a ban may have changed.
    const unsubscribe = onAuthError((status) =>
      status === 401 ? leave() : checkSession(),
    );
    checkSession();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [leave]);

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
    leave();
    router.refresh();
  }

  if (!user) {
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
            onChanged={() => setUser({ ...user, must_change_password: false })}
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

  return (
    <StaffPanel
      key={user.username}
      siteUrl={siteUrl}
      user={user}
      error={error}
      onLogout={handleLogout}
    />
  );
}

function StaffPanel({
  siteUrl,
  user,
  error,
  onLogout: handleLogout,
}: {
  siteUrl: string;
  user: User;
  error: string;
  onLogout: () => void;
}) {
  const notifications = useResource(getStaffNotifications, POLL_INTERVALS.notifications);
  const unreadCount = notifications.data?.filter((item) => !item.read_at).length ?? 0;
  const contentRef = useRef<HTMLDivElement>(null);
  const panel = useMemo(
    () => ({ onSaved: notifications.refresh }),
    [notifications.refresh],
  );

  const isAdmin = user.role === "admin";
  const canCreateEvents = isAdmin || user.role === "president" || user.role === "secretary";
  const canManagePresentation = isAdmin || user.role === "president";

  const sections: {
    id: string;
    label: string;
    preload?: () => Promise<unknown>;
    render: () => ReactNode;
  }[] = [
    {
      id: "notificari",
      label: "Notificări",
      render: () => <AdminNotifications notifications={notifications} />,
    },
    {
      id: "sesizari",
      label: "Sesizări",
      preload: loaders.feedback,
      render: () => <AdminFeedback kind="complaints" isAdmin={isAdmin} />,
    },
    {
      id: "propuneri",
      label: "Cutia cu idei",
      preload: loaders.feedback,
      render: () => <AdminFeedback kind="ideas" isAdmin={isAdmin} />,
    },
  ];
  if (canCreateEvents) {
    sections.push({
      id: "evenimente",
      label: "Evenimente",
      preload: loaders.events,
      render: () => <AdminEvents isAdmin={isAdmin} siteUrl={siteUrl} />,
    });
  }
  const memberId = user.member_id;
  if (memberId) {
    sections.push({
      id: "profil",
      label: "Profilul meu",
      preload: loaders.profile,
      render: () => <AdminProfile memberId={memberId} />,
    });
  }
  if (canManagePresentation) {
    sections.push({
      id: "echipa",
      label: "Prezentarea BEx",
      preload: loaders.team,
      render: () => <AdminTeam isAdmin={isAdmin} />,
    });
  }
  // The same roles that may upload: administrator, president and secretary.
  if (canCreateEvents) {
    sections.push({
      id: "media",
      label: "Bibliotecă media",
      preload: loaders.media,
      render: () => <AdminMedia isAdmin={isAdmin} />,
    });
  }
  // Every staff role manages polls.
  sections.push({
    id: "sondaje",
    label: "Sondaje",
    preload: loaders.polls,
    render: () => <AdminPolls />,
  });
  if (isAdmin) {
    sections.push(
      {
        id: "continut",
        label: "Conținut site",
        preload: loaders.content,
        render: () => <AdminContent />,
      },
      {
        id: "intrebari",
        label: "Întrebări frecvente",
        preload: loaders.faq,
        render: () => <AdminFaq />,
      },
      {
        id: "conturi",
        label: "Conturi",
        preload: loaders.accounts,
        render: () => <AdminAccounts currentUsername={user.username} />,
      },
      {
        id: "browsere-blocate",
        label: "Browsere blocate",
        preload: loaders.bans,
        render: () => <AdminBans />,
      },
      {
        id: "emailuri",
        label: "E-mailuri",
        preload: loaders.emails,
        render: () => <AdminEmails />,
      },
      {
        id: "monitorizare",
        label: "Monitorizare",
        preload: loaders.monitoring,
        render: () => <AdminMonitoring />,
      },
    );
  }
  sections.push({
    id: "securitate",
    label: "Securitate",
    preload: loaders.security,
    render: () => <AdminSecurity />,
  });
  sections.push({
    id: "parola",
    label: "Parola mea",
    render: () => (
      <section id="parola" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <AdminPasswordForm />
      </section>
    ),
  });

  const hash = useSyncExternalStore(subscribeToHash, readHash, noHash);
  const active = sections.some((section) => section.id === hash) ? hash : "notificari";
  // Opened sections stay mounted but hidden: typed text survives, polling stops.
  const [visited, setVisited] = useState([active]);
  if (!visited.includes(active)) setVisited([...visited, active]);

  // On a phone the menu is above the content, so go to what was just opened.
  function showContent() {
    requestAnimationFrame(() => {
      contentRef.current?.focus({ preventScroll: true });
      contentRef.current?.scrollIntoView();
    });
  }

  const preload = (load?: () => Promise<unknown>) => () => {
    void load?.().catch(() => {});
  };

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <header className="border-b-2 border-brand-gold bg-brand-navy px-5 py-6 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
              Consiliul Școlar al Elevilor CNEAB · spațiu securizat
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
            {sections.map((section) => (
              <a
                key={section.id}
                className="admin-nav-link"
                href={`#${section.id}`}
                aria-current={section.id === active ? "page" : undefined}
                onClick={showContent}
                onMouseEnter={preload(section.preload)}
                onFocus={preload(section.preload)}
              >
                {section.label}
                {section.id === "notificari" && unreadCount > 0 && (
                  <span className="ml-2 rounded-full bg-brand-emerald px-2 py-0.5 text-xs text-white">
                    {unreadCount}
                  </span>
                )}
              </a>
            ))}
          </nav>
        </aside>

        {/* Tall enough that a short skeleton can still be scrolled to the top. */}
        <div ref={contentRef} tabIndex={-1} className="min-h-screen min-w-0 scroll-mt-6 space-y-8">
          <AdminNotice error={error} />
          {user.second_step_missing && (
            <p role="note" className="admin-notice border border-border-subtle bg-bg-page px-4 py-3 text-sm">
              Contul tău de administrator este protejat doar de parolă. Activează autentificarea în doi
              pași sau adaugă un passkey din{" "}
              <a href="/admin#securitate" className="font-semibold underline">
                Securitate
              </a>
              .
            </p>
          )}
          <AdminPanelContext value={panel}>
            {sections
              .filter((section) => section.id === active || visited.includes(section.id))
              .map((section) => (
                <Activity key={section.id} mode={section.id === active ? "visible" : "hidden"}>
                  <SectionBoundary>{section.render()}</SectionBoundary>
                </Activity>
              ))}
          </AdminPanelContext>
        </div>
      </div>
    </main>
  );
}
