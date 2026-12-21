const TAB_WIDTHS = ["w-24", "w-28", "w-20", "w-20"] as const;
const ROW_IDS = [0, 1, 2, 3, 4] as const;

export default function SchoolReviewLoading() {
  return (
    <section
      aria-busy="true"
      className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8"
    >
      <span className="sr-only">Loading submissions review queue</span>

      <div className="w-full motion-safe:animate-pulse motion-reduce:animate-none" aria-hidden>
        <div className="border-b border-[var(--color-separator)] pb-6">
          <div className="h-7 w-40 rounded bg-[var(--color-surface)]" />
          <div className="mt-2 h-4 w-full max-w-2xl rounded bg-[var(--color-surface)]" />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {TAB_WIDTHS.map((widthClass, index) => (
                <div
                  key={index}
                  className={`h-8 rounded-full border border-[var(--color-separator)] bg-[var(--color-surface)] ${widthClass}`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="h-8 w-44 rounded-md border border-[var(--color-separator)] bg-[var(--color-surface)]" />
              <div className="h-8 w-16 rounded-md border border-[var(--color-separator)] bg-[var(--color-surface)]" />
            </div>
          </div>
        </div>

        <div className="mt-6 divide-y divide-[var(--color-separator)] rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]">
          {ROW_IDS.map((id) => (
            <div
              key={id}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-5 w-3/4 max-w-lg rounded bg-[var(--color-surface-alt)]" />
                <div className="h-3.5 w-2/3 max-w-md rounded bg-[var(--color-surface-alt)]" />
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <div className="h-6 w-24 rounded-full bg-[var(--color-surface-alt)]" />
                <div className="h-8 w-16 rounded-md bg-[var(--color-surface-alt)]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
