const SKELETON_CARD_IDS = [0, 1, 2, 3, 4, 5] as const;
const DESKTOP_FILTER_WIDTHS = ["w-28", "w-24", "w-24", "w-16", "w-16"] as const;

export default function HomeLoading() {
  return (
    <section
      aria-busy="true"
      className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8"
    >
      <span className="sr-only">Loading research studies</span>

          <div className="w-full motion-safe:animate-pulse motion-reduce:animate-none" aria-hidden>
            {/* Control zone */}
            <div className="pb-4">
              {/* Search bar placeholder */}
              <div className="mb-3 h-11 w-full rounded-lg border border-[var(--color-separator)] bg-[var(--color-surface)]" />

              {/* Filter chips row — desktop */}
              <div className="hidden flex-wrap items-center gap-2 sm:flex">
                <div className="mr-1 h-4 w-16 rounded bg-[var(--color-surface)]" />
                {DESKTOP_FILTER_WIDTHS.map((widthClass, index) => (
                  <div
                    key={index}
                    className={`h-9 rounded-md border border-[var(--color-separator)] bg-[var(--color-surface)] ${widthClass}`}
                  />
                ))}
              </div>

              {/* Filter button — mobile */}
              <div className="sm:hidden">
                <div className="h-9 w-24 rounded-md border border-[var(--color-separator)] bg-[var(--color-surface)]" />
              </div>

              {/* Heading / count row */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="h-5 w-0.5 rounded-full bg-[var(--color-separator)]" />
                  <div className="h-6 w-32 rounded bg-[var(--color-surface)]" />
                  <div className="hidden h-4 w-px bg-[var(--color-separator)] sm:block" />
                  <div className="h-4 w-20 rounded bg-[var(--color-surface)]" />
                </div>

                <div className="h-8 w-[62px] flex-shrink-0 rounded-md border border-[var(--color-separator)] bg-[var(--color-surface)]" />
              </div>
            </div>

            {/* Separator between control zone and content */}
            <div className="mb-5 border-t border-[var(--color-separator)]" />

            {/* 6-card responsive skeleton grid */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 2xl:grid-cols-3">
              {SKELETON_CARD_IDS.map((id) => (
                <article
                  key={id}
                  className="flex h-full flex-col overflow-hidden rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]"
                >
                  <div className="aspect-[3/2] w-full flex-shrink-0 border-b border-[var(--color-separator)] bg-[var(--color-surface-alt)]" />
                  <div className="flex flex-1 flex-col gap-2 px-4 py-4">
                    <div className="space-y-1.5">
                      <div className="h-3 w-2/3 rounded bg-[var(--color-surface-alt)]" />
                      <div className="h-3 w-12 rounded bg-[var(--color-surface-alt)]" />
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <div className="h-4 w-full rounded bg-[var(--color-surface-alt)]" />
                      <div className="h-4 w-4/5 rounded bg-[var(--color-surface-alt)]" />
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <div className="h-3 w-full rounded bg-[var(--color-surface-alt)]" />
                      <div className="h-3 w-full rounded bg-[var(--color-surface-alt)]" />
                      <div className="h-3 w-3/5 rounded bg-[var(--color-surface-alt)]" />
                    </div>
                    <div className="mt-auto flex items-center gap-2 pt-4">
                      <div className="h-5 w-24 rounded-full bg-[var(--color-surface-alt)]" />
                      <div className="h-5 w-14 rounded-full bg-[var(--color-surface-alt)]" />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
  );
}
