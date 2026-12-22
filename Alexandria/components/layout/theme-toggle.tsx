"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useLocalStorageValue } from "@/components/layout/use-local-storage-value";
import { ActionTooltip } from "@/components/ui/tooltip";

type Theme = "dark" | "light";

type ThemeToggleProps = {
  presentation?: "icon" | "tile" | "strip";
  className?: string;
};

const THEME_TRANSITION_MS = 320;
let fallbackTransitionTimer: number | null = null;

function applyThemeWithTransition(next: Theme, onCommit: () => void) {
  const root = document.documentElement;
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const commit = () => {
    root.dataset.theme = next;
    flushSync(onCommit);
  };

  if (prefersReducedMotion) {
    commit();
    return;
  }

  // Prefer the View Transitions API for a single GPU-composited crossfade
  // so backgrounds, borders, text, and inverted SVG marks stay in sync.
  const startViewTransition = (
    document as Document & {
      startViewTransition?: (callback: () => void) => { finished: Promise<void> };
    }
  ).startViewTransition;

  if (typeof startViewTransition === "function") {
    startViewTransition.call(document, commit);
    return;
  }

  // Fallback for browsers without View Transitions: temporarily scope
  // color/filter transitions to the root while switching.
  if (fallbackTransitionTimer !== null) {
    window.clearTimeout(fallbackTransitionTimer);
  }
  root.setAttribute("data-theme-transitioning", "");
  commit();
  fallbackTransitionTimer = window.setTimeout(() => {
    root.removeAttribute("data-theme-transitioning");
    fallbackTransitionTimer = null;
  }, THEME_TRANSITION_MS);
}

export function ThemeToggle({
  presentation = "icon",
  className,
}: ThemeToggleProps) {
  const [storedTheme, setStoredTheme] = useLocalStorageValue("alexandria-theme");
  const theme: Theme = storedTheme === "light" ? "light" : "dark";

  useEffect(() => {
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme;
    }
  }, [theme]);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    applyThemeWithTransition(next, () => setStoredTheme(next));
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
          ? `inline-flex min-h-[52px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border border-[var(--color-border-interactive)] bg-[var(--color-text)]/5 px-1 text-[var(--color-text-muted)] transition-[border-color,color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-[var(--color-text)]/10 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] ${className ?? ""}`
          : presentation === "strip"
          ? `inline-flex cursor-pointer items-center justify-center rounded-lg border border-[var(--color-border-interactive)] bg-transparent text-[var(--color-text-muted)] transition-[border-color,color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-[var(--color-text)]/5 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] ${className ?? "h-9 w-full"}`
          : `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[var(--color-border-interactive)] bg-[var(--color-surface)]/70 text-[var(--color-text)] transition-[border-color,color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] ${className ?? ""}`
      }
    >
      <span
        className="relative inline-flex h-[17px] w-[17px] items-center justify-center"
        aria-hidden
      >
        <Sun
          size={17}
          className="absolute scale-100 rotate-0 text-[var(--color-pronunciation)] opacity-100 transition-[opacity,scale,rotate,transform] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none [html[data-theme=light]_&]:scale-75 [html[data-theme=light]_&]:-rotate-45 [html[data-theme=light]_&]:opacity-0"
        />
        <Moon
          size={17}
          className="absolute scale-75 rotate-45 text-[var(--color-text)] opacity-0 transition-[opacity,scale,rotate,transform] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none [html[data-theme=light]_&]:scale-100 [html[data-theme=light]_&]:rotate-0 [html[data-theme=light]_&]:opacity-100"
        />
      </span>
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
