import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MinimalHeader } from "@/components/layout/minimal-header";

export const metadata: Metadata = {
  title: { absolute: "Alexandria — DCISM Thesis & Capstone Hub" },
  description:
    "Search completed USC DCISM theses and capstones as a guest, or sign in with your @usc.edu.ph account to submit work and read works in progress.",
};

export default function Landing() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[var(--color-bg)] text-[var(--color-text)]">
      <a
        href="#main-content"
        className="sr-only fixed top-4 left-4 z-[60] rounded-md bg-[var(--color-brand)] px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to content
      </a>

      <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 content-start px-5 pb-36 pt-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-6 sm:px-10 sm:pb-40 sm:pt-14 lg:px-16 lg:pt-16">
        <MinimalHeader className="sm:col-start-2 sm:row-start-1 sm:pt-3 lg:pt-7" />

        {/* Hero section */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mt-4 focus:outline-none sm:col-start-1 sm:row-start-1 sm:mt-0"
        >
          <div className="max-w-4xl">
            {/* Wordmark + Hub Title */}
            <h1>
              <span className="flex flex-wrap items-end gap-x-2.5 gap-y-1 sm:flex-nowrap sm:gap-x-3.5 sm:gap-y-2">
                <span className="shrink-0 whitespace-nowrap pl-[0.02em] -ml-[0.02em] pr-[0.09em] font-[var(--font-khula)] text-[clamp(2.75rem,15vw,7.5rem)] font-extrabold leading-none tracking-[-0.06em] bg-[conic-gradient(from_180deg_at_50%_50%,#368bfe_0deg,#1752f0_180deg,#368bfe_360deg)] bg-clip-text text-transparent sm:text-[clamp(4rem,8vw,7.5rem)]">
                  ALEXANDRIA
                </span>
                <span className="pb-1 text-sm font-medium whitespace-nowrap text-[var(--color-pronunciation)] sm:pb-3 sm:text-base">
                  Vivlio!
                </span>
              </span>

              <span className="mt-1 block max-w-[18ch] text-[clamp(2rem,10vw,3.45rem)] font-black leading-[0.98] tracking-[-0.04em] text-[var(--color-text)] sm:max-w-none sm:whitespace-nowrap sm:text-[clamp(2.25rem,4vw,3.45rem)] sm:leading-[0.95]">
                Research and Capstone Hub
              </span>
            </h1>

            <p className="mt-5 text-lg font-semibold text-[var(--color-text-muted)] sm:text-[26px]">
              by DCISM, for DCISM
            </p>

            <p className="mt-4 max-w-[54ch] text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
              Read completed public theses as a guest, or sign in with your{" "}
              <span className="font-medium text-[var(--color-text)]">
                @usc.edu.ph
              </span>{" "}
              account to submit research and view works in progress.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3 sm:mt-10">
              <Link
                href="/home"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--color-brand)] px-7 text-base font-semibold text-white transition-[background-color,transform] duration-150 ease-out motion-reduce:transition-none hover:bg-[color-mix(in_oklch,var(--color-brand),black_12%)] motion-safe:active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
              >
                Browse as Guest
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>

              <Link
                href="/login"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-[var(--color-border-interactive)] bg-[var(--color-surface)]/85 px-6 text-base font-semibold text-[var(--color-text)] transition-[border-color,background-color,transform] duration-150 ease-out motion-reduce:transition-none hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-surface)] motion-safe:active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
              >
                Sign In
              </Link>
            </div>

            <p className="mt-4 text-sm text-[var(--color-text-muted)]">
              Have a USC email without an account yet?{" "}
              <Link
                href="/sign-up"
                className="inline-flex min-h-11 items-center rounded-md px-1 font-semibold text-[var(--color-brand-text)] underline decoration-[var(--color-brand-text)]/60 underline-offset-4 hover:decoration-[var(--color-brand-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
              >
                Create a @usc.edu.ph account
              </Link>
            </p>
          </div>
        </main>
      </div>

      {/* Wave decoration */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[28vh] sm:h-[32vh]"
        aria-hidden="true"
      >
        <Image
          src="/landing-waves.svg"
          alt=""
          fill
          priority
          className="object-cover object-bottom"
        />
      </div>
    </div>
  );
}
