"use client";

import { useEffect, useState } from "react";

import type { User } from "@/lib/api";
import { READ_TIMEOUT_MS } from "@/lib/polling";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const INSTALLABLE_ROLES = new Set([
  "admin",
  "president",
  "vice_president",
  "secretary",
]);

// Its own request: this component is on every page and must not bring the staff API with it.
async function signedInUser(): Promise<User | null> {
  const response = await fetch("/api/v1/auth/me", {
    cache: "no-store",
    credentials: "include",
    // Only one check runs at a time, so one that never answers must be given up.
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
  });
  // Read a refusal too: an unread answer keeps the request open.
  const body: unknown = await response.json().catch(() => null);
  return response.ok ? (body as User) : null;
}

export function PwaInstallPrompt() {
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    let active = true;
    let serviceWorkerRegistrationStarted = false;
    let checking = false;

    const refreshAuthorization = async () => {
      // Returning to the tab fires both `focus` and `visibilitychange`.
      if (checking) return;
      checking = true;
      try {
        const user = await signedInUser();
        const canInstall = user !== null && INSTALLABLE_ROLES.has(user.role);
        if (!active) return;

        setAuthorized(canInstall);
        if (
          canInstall &&
          !serviceWorkerRegistrationStarted &&
          "serviceWorker" in navigator
        ) {
          serviceWorkerRegistrationStarted = true;
          navigator.serviceWorker
            .register("/sw.js")
            .catch((error: unknown) =>
              console.error("Nu am putut înregistra service worker-ul PWA.", error),
            );
        }
      } catch {
        if (active) setAuthorized(false);
      } finally {
        checking = false;
      }
    };

    void refreshAuthorization();

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshAuthorization();
      }
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    window.addEventListener("focus", refreshAuthorization);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    const authCheck = window.setInterval(() => {
      // A hidden tab checks again when it is shown.
      if (!document.hidden) void refreshAuthorization();
    }, 30_000);

    return () => {
      active = false;
      window.clearInterval(authCheck);
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      window.removeEventListener("focus", refreshAuthorization);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  async function installApp() {
    if (!installPrompt || !authorized) {
      return;
    }

    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch (error) {
      console.error("Nu am putut porni instalarea aplicației.", error);
    } finally {
      setInstallPrompt(null);
    }
  }

  if (!authorized || !installPrompt || installed) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={installApp}
      className="fixed bottom-4 right-4 z-50 cursor-pointer rounded-sm border border-brand-emerald bg-brand-navy px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-brand-emerald focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
    >
      Instalează aplicația Consiliul Școlar al Elevilor CNEAB
    </button>
  );
}
