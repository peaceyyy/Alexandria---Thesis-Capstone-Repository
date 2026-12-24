export function ThesisUploadLoading() {
  return (
    <div
      aria-busy="true"
      className="flex min-h-full flex-col bg-[var(--color-bg)]"
    >
      <span className="sr-only">Loading thesis submission wizard</span>

      <div
        className="border-b border-[var(--color-separator)] px-4 py-5 motion-safe:animate-pulse motion-reduce:animate-none"
        aria-hidden
      >
        <div className="mx-auto flex w-max items-center gap-2 sm:gap-10">
          {Array.from({ length: 7 }).map((_, index) => (
            <div key={index} className="flex flex-col items-center gap-1.5">
              <div className="h-6 w-6 rounded-full border border-[var(--color-separator-mid)] bg-[var(--color-surface)]" />
              <div className="hidden h-2.5 w-12 rounded bg-[var(--color-surface)] sm:block" />
            </div>
          ))}
        </div>
        <div className="mx-auto mt-2 h-3 w-20 rounded bg-[var(--color-surface)] sm:hidden" />
      </div>

      <div
        className="flex-1 px-4 pt-10 pb-24 motion-safe:animate-pulse motion-reduce:animate-none"
        aria-hidden
      >
        <div className="mx-auto w-full max-w-[540px] space-y-7 px-4 sm:px-0">
          <div className="space-y-2">
            <div className="h-7 w-48 rounded bg-[var(--color-surface)]" />
            <div className="h-4 w-full max-w-md rounded bg-[var(--color-surface)]" />
          </div>

          <div className="space-y-5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <div className="h-3 w-24 rounded bg-[var(--color-surface)]" />
                <div className="h-[42px] w-full rounded-lg border border-[var(--color-separator)] bg-[var(--color-surface-alt)]" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="sticky bottom-0 z-30 border-t border-[var(--color-separator-mid)] bg-[var(--color-bg)]/90 backdrop-blur-md motion-safe:animate-pulse motion-reduce:animate-none"
        aria-hidden
      >
        <div className="mx-auto flex max-w-[540px] items-center justify-between gap-4 px-4 py-3 sm:py-4">
          <div className="h-10 w-20 rounded-lg bg-[var(--color-surface)]" />
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className={
                    index === 0
                      ? "h-1 w-5 rounded-full bg-[var(--color-separator-mid)]"
                      : "h-1 w-3 rounded-full bg-[var(--color-separator)]"
                  }
                />
              ))}
            </div>
            <div className="h-2.5 w-20 rounded bg-[var(--color-surface)]" />
          </div>
          <div className="h-10 w-24 rounded-lg bg-[var(--color-surface)]" />
        </div>
      </div>
    </div>
  );
}
