const METADATA_ROWS = [0, 1, 2, 3] as const;

export default function ProfileLoading() {
  return (
    <div
      aria-busy="true"
      className="mx-auto flex min-h-svh w-full max-w-6xl items-center px-5 py-12 sm:px-8 lg:py-16"
    >
      <span className="sr-only">Loading profile</span>

      <section
        aria-hidden
        className="w-full rounded-[7px] border border-[var(--color-separator)] bg-[var(--color-surface)] motion-safe:animate-pulse motion-reduce:animate-none"
      >
        <div className="flex items-center justify-between border-b border-[var(--color-separator)] px-6 py-5 sm:px-8">
          <div className="space-y-2">
            <div className="h-3 w-16 rounded bg-[var(--color-surface-alt)]" />
            <div className="h-6 w-24 rounded bg-[var(--color-surface-alt)]" />
          </div>
          <div className="h-8 w-36 rounded-md bg-[var(--color-surface-alt)]" />
        </div>

        <div className="grid gap-10 p-6 sm:p-8 md:grid-cols-[220px_minmax(0,1fr)] md:items-start lg:gap-14 lg:p-12">
          <div className="mx-auto flex flex-col items-center">
            <div className="h-28 w-28 rounded-full border border-[var(--color-separator)] bg-[var(--color-surface-alt)] sm:h-32 sm:w-32" />
            <div className="mt-5 h-8 w-24 rounded-full bg-[var(--color-surface-alt)]" />
          </div>

          <div className="min-w-0">
            <div className="border-b border-[var(--color-separator)] pb-6">
              <div className="h-3.5 w-24 rounded bg-[var(--color-surface-alt)]" />
              <div className="mt-2 h-8 w-56 max-w-full rounded bg-[var(--color-surface-alt)]" />
            </div>

            <div className="grid gap-x-8 gap-y-6 border-b border-[var(--color-separator)] py-8 sm:grid-cols-[140px_minmax(0,1fr)]">
              {METADATA_ROWS.map((row) => (
                <div key={row} className="contents">
                  <div className="h-4 w-24 rounded bg-[var(--color-surface-alt)]" />
                  <div className="h-4 w-64 max-w-full rounded bg-[var(--color-surface-alt)]" />
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-col gap-4 sm:flex-row">
              <div className="h-10 w-56 rounded-md bg-[var(--color-surface-alt)]" />
              <div className="h-10 w-28 rounded-md bg-[var(--color-surface-alt)]" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
