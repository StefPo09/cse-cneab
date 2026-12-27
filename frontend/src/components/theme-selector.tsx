"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";

type Theme = "system" | "light" | "dark";

const themeLabels: Record<Theme, string> = {
  system: "Sistem",
  light: "Luminoasă",
  dark: "Întunecată",
};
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

function saveThemePreference(nextTheme: Theme) {
  currentTheme = nextTheme;
  document.documentElement.dataset.theme = nextTheme;
  try {
    window.localStorage.setItem(storageKey, nextTheme);
  } catch (error) {
    console.warn("Nu am putut salva preferința pentru temă.", error);
  }
  window.dispatchEvent(new Event(themeChangeEvent));
}

export function ThemeSelector() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const theme = useSyncExternalStore(
    subscribeToTheme,
    readTheme,
    getServerTheme,
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    menuRef.current
      ?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
      ?.focus();

    function closeOnOutsideClick(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isOpen]);

  function handleThemeSelect(nextTheme: Theme) {
    saveThemePreference(nextTheme);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const options = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]',
      ) ?? [],
    );
    const currentIndex = options.indexOf(event.currentTarget);
    let nextIndex: number;

    switch (event.key) {
      case "ArrowDown":
        nextIndex = (currentIndex + 1) % options.length;
        break;
      case "ArrowUp":
        nextIndex = (currentIndex - 1 + options.length) % options.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = options.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    options[nextIndex]?.focus();
  }

  return (
    <div
      ref={containerRef}
      onKeyDown={handleMenuKeyDown}
      className="fixed bottom-4 left-4 z-40"
    >
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Temă de afișare: ${themeLabels[theme]}`}
        aria-controls="theme-options"
        className="flex min-h-16 cursor-pointer items-center gap-3 border border-white/15 border-l-4 border-l-brand-gold bg-brand-navy px-3 text-left shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
      >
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
        <span className="grid gap-0.5 text-left">
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">
            Aspect
          </span>
          <span className="text-sm font-semibold text-white">
            {themeLabels[theme]}
          </span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className={`ml-2 size-4 shrink-0 text-white/75 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
        >
          <path
            d="m5 7.5 5 5 5-5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        ref={menuRef}
        id="theme-options"
        role="menu"
        aria-label="Alege tema"
        hidden={!isOpen}
        className="absolute bottom-full left-0 mb-2 grid min-w-full gap-1 border border-white/15 border-b-2 border-b-brand-gold bg-brand-navy p-2 shadow-lg"
      >
        {(["system", "light", "dark"] as const).map((option) => {
          const selected = theme === option;

          return (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => handleThemeSelect(option)}
              onKeyDown={handleOptionKeyDown}
              className={`flex min-h-11 min-w-52 cursor-pointer items-center justify-between gap-6 px-3 text-left text-sm font-medium transition ${
                selected
                  ? "bg-brand-emerald text-white"
                  : "text-white/85 hover:bg-white/10 hover:text-white"
              }`}
            >
              {themeLabels[option]}
              {selected && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  className="size-4 shrink-0"
                >
                  <path
                    d="m4 10 4 4 8-8"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
