const ROW_IDS = [0, 1, 2, 3, 4] as const;

export default function SchoolSubmissionsLoading() {
  return (
    <section
      aria-busy="true"
      className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8"
    >
      <span className="sr-only">Loading your submissions</span>

      <div className="w-full motion-safe:animate-pulse motion-reduce:animate-none" aria-hidden>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-separator)] pb-6">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-7 w-44 rounded bg-[var(--color-surface)]" />
            <div className="h-4 w-full max-w-2xl rounded bg-[var(--color-surface)]" />
          </div>
          <div className="h-9 w-36 shrink-0 rounded-md bg-[var(--color-surface)]" />
        </div>

        <div className="mt-6 space-y-2.5">
          <div className="h-3.5 w-full max-w-xl rounded bg-[var(--color-surface)]" />
          <div className="h-3.5 w-full max-w-lg rounded bg-[var(--color-surface)]" />
        </div>

        <div className="mt-8 divide-y divide-[var(--color-separator)] rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]">
          {ROW_IDS.map((id) => (
            <div
              key={id}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-5 w-2/3 max-w-lg rounded bg-[var(--color-surface-alt)]" />
                <div className="h-3.5 w-1/2 max-w-md rounded bg-[var(--color-surface-alt)]" />
                <div className="h-3 w-3/4 max-w-xl rounded bg-[var(--color-surface-alt)]" />
              </div>
              <div className="h-6 w-24 shrink-0 rounded-full bg-[var(--color-surface-alt)]" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
