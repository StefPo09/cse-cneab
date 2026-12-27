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
    <div className="fixed bottom-4 left-4 z-40 flex min-h-11 items-center gap-2 border border-border-subtle bg-bg-surface px-3 shadow-md">
      <label
        htmlFor="theme-selector"
        className="text-xs font-semibold text-text-secondary"
      >
        Temă
      </label>
      <select
        id="theme-selector"
        aria-label="Temă de afișare"
        value={theme}
        onChange={handleChange}
        className="min-h-11 bg-bg-surface text-sm font-medium text-text-primary outline-none"
      >
        <option value="system">Sistem</option>
        <option value="light">Luminoasă</option>
        <option value="dark">Întunecată</option>
      </select>
    </div>
  );
}
