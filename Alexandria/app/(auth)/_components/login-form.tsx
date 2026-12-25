"use client";

import { Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import type { FieldErrors, LoginInput } from "@/lib/auth/auth-contract";
import { authGateway, type AuthGateway } from "@/lib/auth/auth-gateway";
import { getPostAuthDestination } from "@/lib/auth/auth-routing";
import { normalizeEmail, validateLoginInput } from "@/lib/auth/auth-validation";
import { AuthField } from "./auth-field";
import { AuthTabs } from "./auth-tabs";
import { PasswordField } from "./password-field";
import { useResendVerification } from "./use-resend-cooldown";

export function LoginForm({
  gateway = authGateway,
  deactivated = false,
  registered = false,
  verified = false,
}: {
  gateway?: AuthGateway;
  deactivated?: boolean;
  registered?: boolean;
  verified?: boolean;
}) {
  const router = useRouter();
  const [input, setInput] = useState<LoginInput>({ email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors<LoginInput>>({});
  const [serviceError, setServiceError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState(false);
  const [pending, setPending] = useState(false);
  const {
    cooldownSeconds,
    resending,
    feedback: resendFeedback,
    setFeedback: setResendFeedback,
    resend,
  } = useResendVerification(gateway, input.email);

  useEffect(() => {
    if (deactivated) {
      void gateway.clearSession();
    }
  }, [deactivated, gateway]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateLoginInput(input);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstInvalidId = nextErrors.email
        ? "login-email"
        : "login-password";
      document.getElementById(firstInvalidId)?.focus();
      return;
    }

    setErrors({});
    setServiceError(null);
    setResendFeedback(null);
    setPending(true);
    const email = normalizeEmail(input.email);
    const result = await gateway.login(email, input.password);
    setPending(false);

    if (result.error) {
      setServiceError({
        code: result.error.code,
        message: result.error.message,
      });
      return;
    }

    router.replace(getPostAuthDestination(result.data.role));
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={pending}
      aria-labelledby="login-form-heading"
      className="flex flex-col gap-4"
    >
      <AuthTabs active="login" />

      <div className="space-y-1">
        <h2
          id="login-form-heading"
          className="text-lg font-bold tracking-tight text-[var(--color-text)]"
        >
          Log in with @usc.edu.ph
        </h2>
      </div>

      {verified ? (
        <p
          role="status"
          className="rounded-lg border border-[var(--color-chip-green-bd)] bg-[var(--color-chip-green-bg)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--color-chip-green-text)]"
        >
          Email verified. Log in with your USC email.
        </p>
      ) : registered ? (
        <p
          role="status"
          className="rounded-lg border border-[var(--color-chip-green-bd)] bg-[var(--color-chip-green-bg)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--color-chip-green-text)]"
        >
          Account created. Check your @usc.edu.ph inbox to verify before logging
          in.
        </p>
      ) : null}
      {deactivated ? (
        <p
          role="alert"
          className="rounded-lg border border-[var(--color-chip-red-bd)] bg-[var(--color-chip-red-bg)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--color-danger-text)]"
        >
          This account is deactivated. Contact an administrator to restore
          access.
        </p>
      ) : null}
      <AuthField
        id="login-email"
        name="email"
        label="USC email"
        type="email"
        required
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="@usc.edu.ph"
        value={input.email}
        onChange={(event) => {
          const email = event.target.value;
          setInput((current) => ({ ...current, email }));
          if (errors.email) {
            setErrors((current) => ({ ...current, email: undefined }));
          }
        }}
        icon={<Mail size={18} />}
        error={errors.email}
      />
      <PasswordField
        id="login-password"
        name="password"
        label="Password"
        required
        autoComplete="current-password"
        placeholder="Enter your password"
        value={input.password}
        onChange={(event) => {
          const password = event.target.value;
          setInput((current) => ({ ...current, password }));
          if (errors.password) {
            setErrors((current) => ({ ...current, password: undefined }));
          }
        }}
        error={errors.password}
      />
      <div className="-mt-2 flex justify-end">
        <button
          type="button"
          aria-expanded={recoveryNotice}
          aria-controls="login-recovery-notice"
          onClick={() => setRecoveryNotice((current) => !current)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-md px-1.5 text-[13px] font-medium text-[var(--color-text-muted)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
        >
          Forgot Password?
        </button>
      </div>
      {recoveryNotice ? (
        <p
          id="login-recovery-notice"
          role="status"
          className="rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--color-text-muted)] sm:text-[13px]"
        >
          Self-service password reset is not enabled yet. Contact a DCISM
          administrator to reset your access.
        </p>
      ) : null}
      {serviceError ? (
        <div className="rounded-lg border border-[var(--color-chip-red-bd)] bg-[var(--color-chip-red-bg)] px-3.5 py-3 text-sm text-[var(--color-danger-text)]">
          <p role="alert">{serviceError.message}</p>
          {serviceError.code === "EMAIL_NOT_CONFIRMED" ? (
            <div className="mt-2.5 flex flex-col gap-2 border-t border-[var(--color-chip-red-bd)] pt-2.5">
              <button
                type="button"
                disabled={resending || cooldownSeconds > 0}
                onClick={() => void resend(input.email)}
                className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-lg border border-[var(--color-border-interactive)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-text)] transition-[border-color,background-color] duration-150 ease-out motion-reduce:transition-none hover:border-[var(--color-brand-bright)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] disabled:cursor-not-allowed disabled:border-[var(--color-separator-mid)] disabled:bg-[var(--color-bg)] disabled:text-[var(--color-text-muted)]"
              >
                {resending
                  ? "Sending..."
                  : cooldownSeconds > 0
                    ? `Resend available in ${cooldownSeconds}s`
                    : "Resend verification email"}
              </button>
              {resendFeedback ? (
                <p
                  role="status"
                  className={`text-xs ${
                    resendFeedback.tone === "error"
                      ? "text-[var(--color-danger-text)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {resendFeedback.message}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full cursor-pointer rounded-lg bg-[var(--color-brand)] px-6 text-base font-semibold text-white transition-[background-color,transform] duration-150 ease-out motion-reduce:transition-none hover:bg-[color-mix(in_oklch,var(--color-brand),black_12%)] motion-safe:enabled:active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)] disabled:cursor-wait disabled:opacity-75"
      >
        {pending ? "Logging in..." : "Login"}
      </button>
    </form>
  );
}
