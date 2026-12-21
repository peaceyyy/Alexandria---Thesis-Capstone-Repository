"use client";

import Image from "next/image";
import { ArrowUpRight, XIcon } from "lucide-react";
import { CreditSocialLinks } from "@/components/credits/social-links";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  ACKNOWLEDGMENTS,
  ALEXANDRIA_GITHUB_URL,
  CONTRIBUTORS,
  ORGANIZATIONS,
  ORIGIN_PARAGRAPHS,
  STACK_ITEMS,
} from "@/lib/credits";
import { cn } from "@/lib/utils";

type CreditsModalProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Scrollable floating credits modal with a blurred backdrop. */
export default function CreditsModal({
  isOpen,
  onOpenChange,
}: CreditsModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/55 backdrop-blur-md"
        className="flex max-h-[min(84dvh,760px)] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-xl border border-[var(--color-separator-mid)] bg-[var(--color-bg)] p-0 shadow-2xl ring-0 sm:max-w-2xl"
      >
        {/* Fixed header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--color-separator-mid)] px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
          <DialogHeader className="min-w-0 gap-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
              Colophon
            </p>
            <DialogTitle className="text-xl font-bold tracking-[-0.02em] text-[var(--color-text)] sm:text-2xl">
              The people behind Alexandria
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-[var(--color-text-muted)]">
              Built by DCISM students to keep department research readable,
              searchable, and ready to build on.
            </DialogDescription>
          </DialogHeader>

          <DialogClose
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close credits</span>
          </DialogClose>
        </div>

        {/* Scrollable body */}
        <TooltipProvider>
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6">
            {/* Origin */}
            <section aria-labelledby="credits-origin-heading">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                Origin
              </p>
              <h3
                id="credits-origin-heading"
                className="mt-1.5 text-base font-bold tracking-[-0.015em] text-[var(--color-text)]"
              >
                Why Alexandria exists
              </h3>
              <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-[var(--color-text-muted)]">
                {ORIGIN_PARAGRAPHS.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>

            {/* People — equal 2×3 grid + slim acknowledgment row */}
            <section
              aria-labelledby="credits-people-heading"
              className="border-t border-[var(--color-separator-mid)] pt-6"
            >
              <div className="mb-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                  Maintainers &amp; Builders
                </p>
                <h3
                  id="credits-people-heading"
                  className="mt-1.5 text-base font-bold tracking-[-0.015em] text-[var(--color-text)]"
                >
                  People who built this
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CONTRIBUTORS.map((person) => (
                  <article
                    key={person.name}
                    className="flex flex-col justify-between gap-2.5 rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold leading-snug tracking-[-0.01em] text-[var(--color-text)]">
                          {person.name}
                        </h4>
                        <p className="mt-0.5 text-xs font-medium text-[var(--color-text-muted)]">
                          {person.role}
                        </p>
                      </div>
                      <CreditSocialLinks
                        name={person.name}
                        githubUrl={person.githubUrl}
                        linkedinUrl={person.linkedinUrl}
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
                      {person.contribution}
                    </p>
                  </article>
                ))}
              </div>

              {ACKNOWLEDGMENTS.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] px-4 py-3 text-sm">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
                    Special thanks
                  </span>
                  <span
                    className="text-[var(--color-text-muted)]"
                    aria-hidden="true"
                  >
                    ·
                  </span>
                  {ACKNOWLEDGMENTS.map((person) => (
                    <div
                      key={person.name}
                      className="flex flex-wrap items-baseline gap-x-2"
                    >
                      <span className="font-semibold text-[var(--color-text)]">
                        {person.name}
                      </span>
                      {person.role ? (
                        <span className="text-xs text-[var(--color-text-muted)]">
                          {person.role}
                        </span>
                      ) : null}
                      {person.note ? (
                        <span className="text-xs text-[var(--color-text-muted)]">
                          — {person.note}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Organizations */}
            <section
              aria-labelledby="credits-orgs-heading"
              className="border-t border-[var(--color-separator-mid)] pt-6"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
                Organizations
              </p>
              <h3
                id="credits-orgs-heading"
                className="mt-1.5 text-base font-bold tracking-[-0.015em] text-[var(--color-text)]"
              >
                Stewardship &amp; early support
              </h3>
              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {ORGANIZATIONS.map((org) => (
                  <div
                    key={org.shortName}
                    className="flex items-start gap-3.5 rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] p-4"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                      <Image
                        src={org.logoSrc}
                        alt={org.logoAlt}
                        width={org.logoWidth}
                        height={org.logoHeight}
                        className={cn(
                          "object-contain select-none",
                          org.logoClassName,
                        )}
                      />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={cn(
                          "text-[11px] font-semibold uppercase tracking-[0.1em]",
                          org.isPrimary
                            ? "text-[var(--color-brand-text)]"
                            : "text-[var(--color-text-muted)]",
                        )}
                      >
                        {org.shortName} · {org.badge}
                      </p>
                      <h4 className="mt-1 text-sm font-bold leading-snug text-[var(--color-text)]">
                        {org.name}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-muted)]">
                        {org.role}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-[var(--color-separator-mid)] pt-5">
              <div className="flex flex-col gap-2.5 text-xs leading-relaxed text-[var(--color-text-muted)] sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Built with{" "}
                  <span className="font-medium text-[var(--color-text)]">
                    {STACK_ITEMS.join(" · ")}
                  </span>
                </p>
                <a
                  href={ALEXANDRIA_GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Alexandria source repository on GitHub (opens in a new tab)"
                  className="inline-flex w-fit items-center gap-1 font-semibold text-[var(--color-brand-text)] underline decoration-[var(--color-brand-text)]/50 underline-offset-4 hover:decoration-[var(--color-brand-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/40"
                >
                  View repository on GitHub
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </a>
              </div>
            </footer>
          </div>
        </TooltipProvider>
      </DialogContent>
    </Dialog>
  );
}
