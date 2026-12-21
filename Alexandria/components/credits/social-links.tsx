"use client";

import type { ReactNode } from "react";
import { GitHubMark } from "@/components/ui/github-mark";
import { LinkedInMark } from "@/components/ui/linkedin-mark";
import { ActionTooltip } from "@/components/ui/tooltip";

type SocialLinkItemProps = {
  name: string;
  platform: "GitHub" | "LinkedIn";
  url?: string;
  icon: ReactNode;
};

function SocialLinkItem({ name, platform, url, icon }: SocialLinkItemProps) {
  if (url) {
    return (
      <ActionTooltip
        label={`${name} on ${platform} (opens in new tab)`}
        side="top"
      >
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name} on ${platform} (opens in a new tab)`}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] text-[var(--color-text)] transition-[border-color,color,background-color] duration-150 ease-out motion-reduce:transition-none hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface)] hover:text-[var(--color-brand-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/40"
        >
          {icon}
        </a>
      </ActionTooltip>
    );
  }

  return (
    <ActionTooltip label={`No ${platform} link listed`} side="top">
      <span
        role="img"
        aria-label={`${name} — no ${platform} link listed`}
        tabIndex={0}
        className="inline-flex h-8 w-8 shrink-0 cursor-default select-none items-center justify-center rounded-md border border-dashed border-[var(--color-separator)] bg-transparent text-[var(--color-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30"
      >
        <span className="inline-flex items-center justify-center opacity-40 blur-[0.9px]">
          {icon}
        </span>
      </span>
    </ActionTooltip>
  );
}

/**
 * Renders both GitHub and LinkedIn icon slots for a contributor.
 * Provided links open in a new tab; missing links stay visible as slightly
 * blurred, non-interactive placeholders.
 */
export function CreditSocialLinks({
  name,
  githubUrl,
  linkedinUrl,
}: {
  name: string;
  githubUrl?: string;
  linkedinUrl?: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <SocialLinkItem
        name={name}
        platform="GitHub"
        url={githubUrl}
        icon={<GitHubMark size={15} />}
      />
      <SocialLinkItem
        name={name}
        platform="LinkedIn"
        url={linkedinUrl}
        icon={<LinkedInMark size={14} />}
      />
    </div>
  );
}
