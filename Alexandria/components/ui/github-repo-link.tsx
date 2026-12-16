"use client";

import { GitHubMark } from "@/components/ui/github-mark";
import { ActionTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ALEXANDRIA_GITHUB_URL =
  "https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository";

/**
 * Accessible external repository link with explicit new-tab announcement and
 * hover/focus tooltip guidance.
 */
export function GitHubRepoLink({ className }: { className?: string }) {
  return (
    <ActionTooltip
      label="Open Alexandria source on GitHub (opens in new tab)"
      side="bottom"
      align="end"
    >
      <a
        href={ALEXANDRIA_GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open Alexandria source repository on GitHub (opens in a new tab)"
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-interactive)] bg-[var(--color-surface)]/70 text-[var(--color-text-muted)] transition-[border-color,color,background-color] duration-150 ease-out motion-reduce:transition-none hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
          className,
        )}
      >
        <GitHubMark size={19} />
      </a>
    </ActionTooltip>
  );
}
