"use client";

import Link from "next/link";
import { Upload } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ActionTooltip } from "@/components/ui/tooltip";

export function AuthInterceptModal({
  iconOnly = false,
  triggerClassName,
}: {
  iconOnly?: boolean;
  triggerClassName?: string;
}) {
  return (
    <Dialog>
      {iconOnly ? (
        <ActionTooltip label="Sign in with @usc.edu.ph to contribute" side="right">
          <DialogTrigger
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-text)]/5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-text)]/10 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
            aria-label="Sign in to contribute"
          >
            <Upload size={14} aria-hidden />
          </DialogTrigger>
        </ActionTooltip>
      ) : (
        <DialogTrigger
          className={
            triggerClassName ??
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface)] px-4 text-sm font-semibold text-[var(--color-text)] transition-colors hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
          }
        >
          <Upload size={14} aria-hidden />
          <span>Contribute</span>
        </DialogTrigger>
      )}
      <DialogContent className="border-[var(--color-separator-mid)] bg-[var(--color-surface)] p-6 text-[var(--color-text)] sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            @usc.edu.ph Account Required
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-[var(--color-text-muted)]">
            Guests can browse and read completed public theses. Log in or sign
            up with a @usc.edu.ph address to submit papers and view works in
            progress.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex flex-col gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[var(--color-brand)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[color-mix(in_oklch,var(--color-brand),black_12%)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)]"
          >
            Log In
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[var(--color-border-interactive)] bg-transparent px-4 text-sm font-semibold text-[var(--color-text)] transition-colors hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)]"
          >
            Create @usc.edu.ph Account
          </Link>
          <DialogClose className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg px-4 text-xs font-medium text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]">
            Continue browsing as guest
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
