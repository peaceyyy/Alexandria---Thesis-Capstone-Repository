const RELATED_IDS = [0, 1, 2] as const;

export default function ThesisDetailLoading() {
  return (
    <div
      aria-busy="true"
      className="grid grid-cols-1 xl:h-full xl:min-h-0 xl:overflow-hidden xl:grid-cols-[minmax(0,1fr)_320px]"
    >
      <span className="sr-only">Loading thesis details</span>

      <section
        aria-hidden
        className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:overflow-y-auto xl:border-r xl:border-[var(--color-separator)] xl:p-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden motion-safe:animate-pulse motion-reduce:animate-none"
      >
        <div className="mb-6 h-9 w-24 rounded-full border border-[var(--color-separator)] bg-[var(--color-surface)]" />

        <div className="space-y-2.5">
          <div className="h-8 w-4/5 max-w-3xl rounded bg-[var(--color-surface)]" />
          <div className="h-8 w-1/2 max-w-xl rounded bg-[var(--color-surface)]" />
        </div>

        <div className="mt-3 h-4 w-72 max-w-full rounded bg-[var(--color-surface)]" />

        <div className="mt-3 flex flex-wrap gap-2">
          <div className="h-6 w-28 rounded-full bg-[var(--color-surface)]" />
          <div className="h-6 w-40 rounded-full bg-[var(--color-surface)]" />
        </div>

        <div className="mt-6 space-y-2">
          <div className="h-6 w-24 rounded bg-[var(--color-surface)]" />
          <div className="h-4 w-full max-w-4xl rounded bg-[var(--color-surface)]" />
          <div className="h-4 w-full max-w-3xl rounded bg-[var(--color-surface)]" />
          <div className="h-4 w-4/5 max-w-2xl rounded bg-[var(--color-surface)]" />
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <div className="h-7 w-28 rounded-full bg-[var(--color-surface)]" />
          <div className="h-7 w-20 rounded-full bg-[var(--color-surface)]" />
          <div className="h-7 w-24 rounded-full bg-[var(--color-surface)]" />
        </div>

        <div className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="h-6 w-20 rounded bg-[var(--color-surface)]" />
            <div className="flex gap-2">
              <div className="h-8 w-28 rounded-md bg-[var(--color-surface)]" />
              <div className="h-8 w-24 rounded-md bg-[var(--color-surface)]" />
            </div>
          </div>
          <div className="mt-3 h-[72vh] min-h-[32rem] w-full rounded-lg border border-[var(--color-separator)] bg-[var(--color-surface)]" />
        </div>
      </section>

      <aside
        aria-hidden
        className="border-t border-[var(--color-separator)] px-4 py-6 sm:px-6 xl:overflow-y-auto xl:border-t-0 xl:border-l xl:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden motion-safe:animate-pulse motion-reduce:animate-none"
      >
        <div className="rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface-alt)] p-4">
          <div className="h-6 w-36 rounded bg-[var(--color-surface)]" />
          <div className="mt-3 space-y-2.5">
            <div className="h-3.5 w-full rounded bg-[var(--color-surface)]" />
            <div className="h-3.5 w-5/6 rounded bg-[var(--color-surface)]" />
            <div className="h-3.5 w-2/3 rounded bg-[var(--color-surface)]" />
          </div>
        </div>

        <div className="mt-6">
          <div className="h-6 w-48 rounded bg-[var(--color-surface)]" />
          <div className="mt-4 space-y-4">
            {RELATED_IDS.map((id) => (
              <div key={id} className="border-b border-[var(--color-separator)] pb-4">
                <div className="h-4 w-5/6 rounded bg-[var(--color-surface)]" />
                <div className="mt-2 h-3.5 w-2/3 rounded bg-[var(--color-surface)]" />
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
