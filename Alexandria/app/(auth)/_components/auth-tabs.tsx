import Link from "next/link";

export function AuthTabs({ active }: { active: "login" | "sign-up" }) {
  return (
    <nav
      aria-label="Authentication"
      className="grid min-h-[52px] grid-cols-2 rounded-lg border border-[var(--color-border-interactive)] bg-[var(--color-bg)] p-1"
    >
      <Link
        href="/login"
        aria-current={active === "login" ? "page" : undefined}
        className={`grid min-h-[42px] place-items-center rounded-[5px] text-sm font-semibold transition-[background-color,color] duration-150 ease-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--color-bg)] ${
          active === "login"
            ? "bg-[var(--color-brand)] text-white"
            : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]"
        }`}
      >
        Log In
      </Link>
      <Link
        href="/sign-up"
        aria-current={active === "sign-up" ? "page" : undefined}
        className={`grid min-h-[42px] place-items-center rounded-[5px] text-sm font-semibold transition-[background-color,color] duration-150 ease-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--color-bg)] ${
          active === "sign-up"
            ? "bg-[var(--color-brand)] text-white"
            : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]"
        }`}
      >
        Sign Up
      </Link>
    </nav>
  );
}
