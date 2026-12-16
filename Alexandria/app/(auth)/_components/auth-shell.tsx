import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AlexandriaBrandLockup } from "@/components/ui/alexandria-brand-lockup";
import { GitHubRepoLink } from "@/components/ui/github-repo-link";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import styles from "./auth-shell.module.css";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <a
        href="#main-content"
        className="sr-only fixed top-4 left-4 z-[60] rounded-md bg-[var(--color-brand)] px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to content
      </a>

      <div className={styles.waves} aria-hidden="true">
        <Image
          src="/landing-waves.svg"
          alt=""
          fill
          priority
          className="object-cover object-bottom"
        />
      </div>

      <TooltipProvider>
        <header className="relative z-10 mx-auto flex h-16 w-full max-w-[1120px] shrink-0 items-center justify-between gap-3 px-5 sm:px-8">
          <ActionTooltip
            label="Go to Alexandria landing page"
            side="bottom"
            align="start"
          >
            <Link
              href="/"
              aria-label="Alexandria home"
              className="inline-flex min-h-11 shrink-0 items-center rounded-md text-[var(--color-text)] no-underline transition-opacity duration-150 ease-out motion-reduce:transition-none hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
            >
              <AlexandriaBrandLockup
                markSize={26}
                wordmarkClassName="text-[18px] font-black sm:text-[19px]"
                priority
              />
            </Link>
          </ActionTooltip>

          <div className="flex shrink-0 items-center gap-3">
            <ThemeToggle />
            <GitHubRepoLink />
          </div>
        </header>
      </TooltipProvider>

      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 mx-auto flex w-full max-w-[1120px] flex-1 items-center px-5 pb-12 pt-4 focus:outline-none sm:px-8 lg:py-6"
      >
        <div className="grid w-full grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1fr)_480px] lg:gap-14">
          <div className="contents lg:col-start-1 lg:row-start-1 lg:block">
            <section className="order-1 mx-auto w-full max-w-[480px] lg:mx-0 lg:max-w-none">
              <p className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.06em] uppercase text-[var(--color-text-muted)]">
                <span className="text-sm font-semibold tracking-normal normal-case text-[var(--color-pronunciation)]">
                  Vivlio!
                </span>
                <span aria-hidden className="text-[var(--color-separator-mid)]">
                  /
                </span>
                <span>USC · DCISM</span>
              </p>

              <h1 className="mt-2 text-[clamp(1.85rem,3.4vw,2.7rem)] leading-[1.06] font-black tracking-[-0.03em] text-[var(--color-text)]">
                Thesis and Capstone Hub
              </h1>

              <p className="mt-2 text-base font-semibold text-[var(--color-text-muted)] sm:text-lg">
                by DCISM, for DCISM
              </p>
            </section>

            <section
              aria-label="Account capabilities and guest access"
              className="order-3 mx-auto w-full max-w-[480px] space-y-4 border-t border-[var(--color-separator)] pt-5 lg:mx-0 lg:mt-6 lg:max-w-[44ch]"
            >
              <div>
                <h2 className="text-sm font-semibold text-[var(--color-text)]">
                  With a @usc.edu.ph account
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-muted)] sm:text-[13px]">
                  Submit theses and capstones you represent, track review
                  feedback, and read approved works in progress across DCISM.
                </p>
              </div>

              <div className="border-t border-[var(--color-separator)] pt-3">
                <Link
                  href="/home"
                  className="group -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-[var(--color-text)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:text-[var(--color-brand-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
                >
                  <span>Browse as guest</span>
                  <ArrowRight
                    size={15}
                    aria-hidden
                    className="transition-transform duration-150 ease-out motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </Link>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-text-muted)] sm:text-[13px]">
                  Limited to completed, already-published theses (mostly alumni
                  archives). Works in progress and submissions require a
                  @usc.edu.ph account.
                </p>
              </div>
            </section>
          </div>

          <div className="order-2 mx-auto w-full max-w-[480px] rounded-xl border border-[var(--color-separator-mid)] bg-[var(--color-surface)] p-5 sm:p-6 lg:col-start-2 lg:row-start-1 lg:mx-0">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
