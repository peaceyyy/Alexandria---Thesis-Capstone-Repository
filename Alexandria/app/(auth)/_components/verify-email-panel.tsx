"use client";

import { AlertCircle, ArrowLeft, Mail, MailCheck } from "lucide-react";
import Link from "next/link";
import type { FormEvent } from "react";
import { useState } from "react";
import { authGateway, type AuthGateway } from "@/lib/auth/auth-gateway";
import { isUscEmail, normalizeEmail } from "@/lib/auth/auth-validation";
import { AuthField } from "./auth-field";
import { useResendVerification } from "./use-resend-cooldown";

type VerificationMode = "pending" | "error";

const ERROR_COPY: Record<string, { title: string; description: string }> = {
  expired: {
    title: "Verification link expired",
    description:
      "This confirmation link is older than 1 hour or was already used. Request a fresh link below.",
  },
  otp_expired: {
    title: "Verification link expired",
    description:
      "This confirmation link is older than 1 hour or was already used. Request a fresh link below.",
  },
  expired_or_invalid: {
    title: "Verification link expired",
    description:
      "This confirmation link has expired or has already been used. Request a new link with your USC email below.",
  },
  pkce_or_expired: {
    title: "Could not verify in this browser",
    description:
      "Your confirmation link expired or was opened in a different browser than the one used to sign up. Request a fresh link below.",
  },
  profile_missing: {
    title: "Profile setup incomplete",
    description:
      "Your email was verified, but your Alexandria profile could not be loaded. Try logging in or contact a DCISM administrator.",
  },
  missing_token: {
    title: "Verification link incomplete",
    description:
      "The confirmation link is missing required details. Enter your @usc.edu.ph email below to send a fresh link.",
  },
};

export function VerifyEmailPanel({
  mode,
  initialEmail = "",
  reason = "",
  gateway = authGateway,
}: {
  mode: VerificationMode;
  initialEmail?: string;
  reason?: string;
  gateway?: AuthGateway;
}) {
  const normalizedInitial = isUscEmail(initialEmail)
    ? normalizeEmail(initialEmail)
    : "";
  const [emailInput, setEmailInput] = useState(normalizedInitial);
  const [emailError, setEmailError] = useState("");
  const { cooldownSeconds, resending, feedback, resend } =
    useResendVerification(gateway, emailInput || normalizedInitial);

  const hasFixedEmail = mode === "pending" && Boolean(normalizedInitial);
  const atIndex = normalizedInitial.lastIndexOf("@");
  const emailLocalPart =
    atIndex >= 0 ? normalizedInitial.slice(0, atIndex) : normalizedInitial;
  const emailDomainPart = atIndex >= 0 ? normalizedInitial.slice(atIndex) : "";
  const errorDetails = ERROR_COPY[reason] ?? {
    title: "Verification link could not be used",
    description:
      "This verification link is invalid or expired. Enter your @usc.edu.ph email below to receive a new link.",
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = hasFixedEmail ? normalizedInitial : emailInput;

    if (!isUscEmail(candidate)) {
      setEmailError("Use your @usc.edu.ph email address.");
      return;
    }

    setEmailError("");
    await resend(candidate);
  }

  return (
    <div>
      <div className="flex items-start gap-3.5">
        <div
          className={`grid size-10 shrink-0 place-items-center rounded-full border ${
            mode === "error"
              ? "border-[var(--color-chip-red-bd)] bg-[var(--color-chip-red-bg)] text-[var(--color-chip-red-text)]"
              : "border-[var(--color-chip-cyan-bd)] bg-[var(--color-chip-cyan-bg)] text-[var(--color-chip-cyan-text)]"
          }`}
        >
          {mode === "error" ? (
            <AlertCircle size={20} aria-hidden />
          ) : (
            <MailCheck size={20} aria-hidden />
          )}
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-snug text-[var(--color-text)]">
            {mode === "error" ? errorDetails.title : "Check your USC inbox"}
          </h2>
          {mode === "error" ? (
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-muted)]">
              {errorDetails.description}
            </p>
          ) : hasFixedEmail ? (
            <div className="mt-1.5 space-y-2 text-sm leading-relaxed text-[var(--color-text-muted)]">
              <p>We sent a verification link to</p>
              <p
                title={normalizedInitial}
                className="inline-block max-w-full rounded-md border border-[var(--color-separator)] bg-[var(--color-bg)] px-2.5 py-1 text-[13px] font-semibold leading-snug text-[var(--color-text)]"
              >
                <span className="[overflow-wrap:anywhere]">
                  {emailLocalPart}
                </span>
                {emailDomainPart ? (
                  <>
                    <wbr />
                    <span className="whitespace-nowrap">{emailDomainPart}</span>
                  </>
                ) : null}
              </p>
              <p>Open the link to activate your account.</p>
            </div>
          ) : (
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-muted)]">
              Open the confirmation link sent to your @usc.edu.ph email to
              activate your account.
            </p>
          )}
        </div>
      </div>

      {mode === "pending" ? (
        <ul className="mt-4 space-y-1.5 border-t border-[var(--color-separator)] pt-4 text-xs leading-relaxed text-[var(--color-text-muted)]">
          <li>
            Check Spam or Promotions if the email does not arrive within a
            minute.
          </li>
          <li>Verification links expire after 1 hour.</li>
        </ul>
      ) : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        className={`${hasFixedEmail ? "mt-2" : "mt-5"} flex flex-col gap-2`}
      >
        {!hasFixedEmail ? (
          <AuthField
            id="verify-resend-email"
            name="email"
            label="USC email"
            type="email"
            required
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="@usc.edu.ph"
            value={emailInput}
            onChange={(event) => {
              setEmailInput(event.target.value);
              if (emailError) setEmailError("");
            }}
            icon={<Mail size={18} />}
            error={emailError}
          />
        ) : null}

        <div className="flex min-h-10 items-center">
          {feedback ? (
            <p
              role={feedback.tone === "error" ? "alert" : "status"}
              className={`text-sm leading-snug ${
                feedback.tone === "error"
                  ? "text-[var(--color-danger-text)]"
                  : "text-[var(--color-success)]"
              }`}
            >
              {feedback.message}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={resending || cooldownSeconds > 0}
          className="min-h-12 w-full cursor-pointer rounded-lg border border-[var(--color-border-interactive)] bg-[var(--color-surface-alt)] px-5 text-sm font-semibold text-[var(--color-text)] transition-[border-color,background-color,transform] duration-150 ease-out motion-reduce:transition-none hover:border-[var(--color-brand-bright)] hover:bg-[var(--color-bg)] motion-safe:enabled:active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)] disabled:cursor-not-allowed disabled:border-[var(--color-separator-mid)] disabled:bg-[var(--color-bg)] disabled:text-[var(--color-text-muted)]"
        >
          {resending
            ? "Sending verification email..."
            : cooldownSeconds > 0
              ? `Resend available in ${cooldownSeconds}s`
              : mode === "error"
                ? "Send new verification link"
                : "Resend verification email"}
        </button>
      </form>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-separator)] pt-4 text-sm">
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 font-semibold text-[var(--color-brand-text)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
        >
          <ArrowLeft size={16} aria-hidden />
          <span>Back to Log In</span>
        </Link>
        <Link
          href="/sign-up"
          className="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-[var(--color-text-muted)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
        >
          Use a different email
        </Link>
      </div>
    </div>
  );
}
