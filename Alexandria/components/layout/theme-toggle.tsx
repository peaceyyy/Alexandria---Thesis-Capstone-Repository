"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { useLocalStorageValue } from "@/components/layout/use-local-storage-value";
import { ActionTooltip } from "@/components/ui/tooltip";

type Theme = "dark" | "light";

type ThemeToggleProps = {
  presentation?: "icon" | "tile" | "strip";
  className?: string;
};

export function ThemeToggle({
  presentation = "icon",
  className,
}: ThemeToggleProps) {
  const [storedTheme, setStoredTheme] = useLocalStorageValue("alexandria-theme");
  const theme: Theme = storedTheme === "light" ? "light" : "dark";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setStoredTheme(next);
  }

  const label = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;

  const button = (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={theme === "light"}
      className={
        presentation === "tile"
          ? `inline-flex min-h-[52px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border border-[var(--color-border-interactive)] bg-[var(--color-text)]/5 px-1 text-[var(--color-text-muted)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-[var(--color-text)]/10 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] ${className ?? ""}`
          : presentation === "strip"
          ? `inline-flex cursor-pointer items-center justify-center rounded-lg border border-[var(--color-border-interactive)] bg-transparent text-[var(--color-text-muted)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-[var(--color-text)]/5 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] ${className ?? "h-9 w-full"}`
          : `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border-interactive)] bg-[var(--color-surface)]/70 text-[var(--color-text)] transition-[border-color,color,background-color] duration-150 ease-out motion-reduce:transition-none hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] ${className ?? ""}`
      }
    >
      {theme === "dark" ? (
        <Sun aria-hidden size={17} className="text-[var(--color-pronunciation)]" />
      ) : (
        <Moon aria-hidden size={17} className="text-[var(--color-text)]" />
      )}
      {presentation === "tile" ? (
        <span className="theme-toggle-tile-label text-[10px] font-semibold leading-none">
          Theme
        </span>
      ) : null}
    </button>
  );

  if (presentation === "tile") {
    return button;
  }

  return (
    <ActionTooltip label={label} side={presentation === "strip" ? "top" : "bottom"}>
      {button}
    </ActionTooltip>
  );
}
