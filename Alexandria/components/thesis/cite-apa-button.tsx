"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Quote } from "lucide-react";
import type { ThesisDetail } from "@/lib/services/types";
import { formatApa7Citation } from "@/lib/domain/citation";
import { useToast } from "@/components/ui/toast-provider";
import { ActionTooltip } from "@/components/ui/tooltip";

type CiteApaButtonProps = {
  thesis: Pick<
    ThesisDetail,
    "title" | "authors" | "year" | "study_type" | "publication_link"
  >;
};

const COPIED_RESET_MS = 2000;

async function copyCitationToClipboard(plainText: string, html: string) {
  if (
    typeof ClipboardItem !== "undefined" &&
    typeof navigator.clipboard?.write === "function"
  ) {
    const item = new ClipboardItem({
      "text/plain": new Blob([plainText], { type: "text/plain" }),
      "text/html": new Blob([html], { type: "text/html" }),
    });
    await navigator.clipboard.write([item]);
    return;
  }

  await navigator.clipboard.writeText(plainText);
}

/**
 * One-click APA 7th citation copy button with an accessible hover and
 * keyboard-focus tooltip explaining what it copies.
 */
export function CiteApaButton({ thesis }: CiteApaButtonProps) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    const fallbackUrl =
      typeof window !== "undefined" ? window.location.href : undefined;
    const { plainText, html } = formatApa7Citation(thesis, {
      url: thesis.publication_link ?? fallbackUrl,
    });

    try {
      await copyCitationToClipboard(plainText, html);
      setCopied(true);
      showToast({
        title: "APA 7th citation copied",
        description: "Paste into your document with italic formatting included.",
        tone: "success",
      });

      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        resetTimerRef.current = null;
      }, COPIED_RESET_MS);
    } catch {
      showToast({
        title: "Could not copy citation",
        description: "Your browser blocked clipboard access. Please try again.",
        tone: "error",
      });
    }
  }

  const tooltipText = copied
    ? "Copied to clipboard"
    : "Copy an APA 7th edition citation to your clipboard";

  return (
    <ActionTooltip label={tooltipText} side="bottom" align="start">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={
          copied
            ? "APA 7th citation copied to clipboard"
            : "Cite this study in APA 7th edition format"
        }
        className={
          copied
            ? "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--color-chip-green-bd)] bg-[var(--color-chip-green-bg)] px-3 text-xs font-semibold text-[var(--color-chip-green-text)] transition-[color,background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklch,var(--color-brand-bright)_25%,transparent)]"
            : "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface-alt)] px-3 text-xs font-semibold text-[var(--color-text)] transition-[color,background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:border-[var(--color-brand-bright)]/45 hover:bg-[var(--color-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklch,var(--color-brand-bright)_25%,transparent)]"
        }
      >
        {copied ? (
          <Check size={14} aria-hidden="true" />
        ) : (
          <Quote size={14} aria-hidden="true" />
        )}
        <span className="inline-grid text-left">
          <span
            className={`col-start-1 row-start-1 ${copied ? "invisible" : "visible"}`}
          >
            Cite APA 7th
          </span>
          <span
            className={`col-start-1 row-start-1 ${copied ? "visible" : "invisible"}`}
            aria-hidden={!copied}
          >
            Copied
          </span>
        </span>
        <span className="sr-only" aria-live="polite">
          {copied ? "APA 7th citation copied to clipboard." : ""}
        </span>
      </button>
    </ActionTooltip>
  );
}
