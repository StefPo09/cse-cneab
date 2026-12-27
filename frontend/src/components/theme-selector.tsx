"use client";

import { useSyncExternalStore, type ChangeEvent } from "react";

type Theme = "system" | "light" | "dark";

const storageKey = "cneab-theme";
const themeChangeEvent = "cneab-theme-change";
let currentTheme: Theme = "system";
let warnedAboutStorage = false;

function isTheme(value: string): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

function readTheme(): Theme {
  try {
    const savedTheme = window.localStorage.getItem(storageKey);
    if (savedTheme && isTheme(savedTheme)) {
      currentTheme = savedTheme;
    }
  } catch (error) {
    if (!warnedAboutStorage) {
      console.warn("Nu am putut citi preferința pentru temă.", error);
      warnedAboutStorage = true;
    }
  }
  return currentTheme;
}

function subscribeToTheme(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(themeChangeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(themeChangeEvent, onChange);
  };
}

function getServerTheme(): Theme {
  return "system";
}

export function ThemeSelector() {
  const theme = useSyncExternalStore(
    subscribeToTheme,
    readTheme,
    getServerTheme,
  );

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextTheme = event.target.value;
    if (!isTheme(nextTheme)) {
      return;
    }

    currentTheme = nextTheme;
    document.documentElement.dataset.theme = nextTheme;
    try {
      window.localStorage.setItem(storageKey, nextTheme);
    } catch (error) {
      console.warn("Nu am putut salva preferința pentru temă.", error);
    }
    window.dispatchEvent(new Event(themeChangeEvent));
  }

  return (
    <div className="fixed bottom-4 left-4 z-40">
      <div className="flex min-h-16 items-center gap-3 border border-white/15 border-l-4 border-l-brand-gold bg-brand-navy px-3 shadow-md">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center bg-white/10 text-brand-gold"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-5"
          >
            {theme === "light" ? (
              <>
                <circle cx="12" cy="12" r="3.5" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </>
            ) : theme === "dark" ? (
              <path d="M20.2 15.3A8.5 8.5 0 0 1 8.7 3.8 8.5 8.5 0 1 0 20.2 15.3Z" />
            ) : (
              <>
                <rect x="3" y="4" width="18" height="13" rx="1.5" />
                <path d="M8 21h8m-4-4v4" />
              </>
            )}
          </svg>
        </span>
        <div className="grid gap-0.5">
          <label
            htmlFor="theme-selector"
            className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65"
          >
            Aspect
          </label>
          <div className="relative">
            <select
              id="theme-selector"
              aria-label="Temă de afișare"
              value={theme}
              onChange={handleChange}
              className="min-h-8 appearance-none bg-transparent pr-6 text-sm font-semibold text-white outline-none"
            >
              <option value="system" className="bg-bg-surface text-text-primary">
                Sistem
              </option>
              <option value="light" className="bg-bg-surface text-text-primary">
                Luminoasă
              </option>
              <option value="dark" className="bg-bg-surface text-text-primary">
                Întunecată
              </option>
            </select>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="pointer-events-none absolute right-0 top-1/2 size-4 -translate-y-1/2 text-white/75"
            >
              <path
                d="m5 7.5 5 5 5-5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
