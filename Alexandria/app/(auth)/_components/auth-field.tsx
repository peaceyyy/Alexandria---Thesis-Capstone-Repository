import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function getAuthControlClassName(
  hasError: boolean,
  className?: string,
): string {
  return cn(
    "h-11 w-full rounded-lg border bg-[var(--color-bg)] px-4 text-base text-[var(--color-text)] placeholder:text-[var(--color-placeholder)] transition-[border-color,box-shadow] duration-150 ease-out motion-reduce:transition-none focus:outline-none focus:ring-3 sm:text-[15px]",
    hasError
      ? "border-[var(--color-danger)] focus:border-[var(--color-danger)] focus:ring-[color-mix(in_oklch,var(--color-danger)_25%,transparent)]"
      : "border-[var(--color-border-interactive)] focus:border-[var(--color-brand-bright)] focus:ring-[color-mix(in_oklch,var(--color-brand-bright)_25%,transparent)]",
    className,
  );
}

export function getAuthDescribedBy(
  id: string | undefined,
  error?: string,
  hint?: string,
  extraIds?: string[],
): string | undefined {
  const ids = [
    error && id ? `${id}-error` : undefined,
    hint && id ? `${id}-hint` : undefined,
    ...(extraIds ?? []),
  ].filter((value): value is string => Boolean(value));

  return ids.length > 0 ? ids.join(" ") : undefined;
}

export function AuthFieldWrapper({
  id,
  label,
  error,
  hint,
  children,
}: {
  id?: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  const errorId = error && id ? `${id}-error` : undefined;
  const hintId = hint && id ? `${id}-hint` : undefined;

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-medium text-[var(--color-text)]"
      >
        {label}
      </label>
      <div className="relative">{children}</div>
      {error ? (
        <p
          id={errorId}
          className="mt-1.5 text-xs font-medium text-[var(--color-danger-text)] sm:text-[13px]"
        >
          {error}
        </p>
      ) : null}
      {hint ? (
        <p
          id={hintId}
          className="mt-1.5 text-xs leading-relaxed text-[var(--color-text-muted)] sm:text-[13px]"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type AuthFieldProps = ComponentProps<"input"> & {
  label: string;
  icon: ReactNode;
  error?: string;
  hint?: string;
};

export function AuthField({
  label,
  icon,
  error,
  hint,
  id,
  className,
  ...inputProps
}: AuthFieldProps) {
  return (
    <AuthFieldWrapper id={id} label={label} error={error} hint={hint}>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={getAuthDescribedBy(id, error, hint)}
        className={getAuthControlClassName(Boolean(error), cn("pr-11", className))}
        {...inputProps}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[var(--color-placeholder)]"
      >
        {icon}
      </span>
    </AuthFieldWrapper>
  );
}
