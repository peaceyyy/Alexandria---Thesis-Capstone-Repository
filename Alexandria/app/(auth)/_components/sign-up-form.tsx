"use client";

import { ChevronDown, Mail, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import type {
  FieldErrors,
  RegistrationFormInput,
  RegisterPayload,
} from "@/lib/auth/auth-contract";
import { authGateway, type AuthGateway } from "@/lib/auth/auth-gateway";
import { getPostAuthDestination } from "@/lib/auth/auth-routing";
import {
  normalizeEmail,
  validateRegistrationInput,
} from "@/lib/auth/auth-validation";
import {
  AuthField,
  AuthFieldWrapper,
  getAuthControlClassName,
  getAuthDescribedBy,
} from "./auth-field";
import { AuthTabs } from "./auth-tabs";
import { PasswordField } from "./password-field";
import { PasswordStrength } from "./password-strength";

const initialInput: RegistrationFormInput = {
  profile_name: "",
  email: "",
  affiliation: "",
  password: "",
  confirm_password: "",
};

export function SignUpForm({
  gateway = authGateway,
}: {
  gateway?: AuthGateway;
}) {
  const router = useRouter();
  const [input, setInput] = useState(initialInput);
  const [errors, setErrors] = useState<FieldErrors<RegistrationFormInput>>({});
  const [serviceError, setServiceError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateRegistrationInput(input);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstInvalidId = nextErrors.profile_name
        ? "sign-up-name"
        : nextErrors.email
          ? "sign-up-email"
          : nextErrors.affiliation
            ? "sign-up-affiliation"
            : nextErrors.password
              ? "sign-up-password"
              : "sign-up-confirm-password";
      document.getElementById(firstInvalidId)?.focus();
      return;
    }

    const payload: RegisterPayload = {
      profile_name: input.profile_name.trim(),
      email: normalizeEmail(input.email),
      affiliation: input.affiliation as RegisterPayload["affiliation"],
      password: input.password,
    };

    setErrors({});
    setServiceError(null);
    setPending(true);
    const result = await gateway.registerMember(payload);
    setPending(false);

    if (result.error) {
      if (result.error.code === "INVALID_EMAIL_DOMAIN") {
        setErrors({ email: result.error.message });
        document.getElementById("sign-up-email")?.focus();
      } else {
        setServiceError({
          code: result.error.code,
          message: result.error.message,
        });
      }
      return;
    }

    if (result.data.requiresEmailVerification) {
      router.push(
        `/verify-email?email=${encodeURIComponent(result.data.email)}`,
      );
      return;
    }

    router.replace(getPostAuthDestination());
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={pending}
      aria-labelledby="sign-up-form-heading"
      className="flex flex-col gap-4"
    >
      <AuthTabs active="sign-up" />

      <h2
        id="sign-up-form-heading"
        className="text-lg font-bold tracking-tight text-[var(--color-text)]"
      >
        Create a member account
      </h2>

      <AuthField
        id="sign-up-name"
        label="Full name"
        name="profile_name"
        required
        autoComplete="name"
        placeholder="Enter your full name"
        value={input.profile_name}
        onChange={(event) => {
          const profile_name = event.target.value;
          setInput((current) => ({ ...current, profile_name }));
          if (errors.profile_name) {
            setErrors((current) => ({ ...current, profile_name: undefined }));
          }
        }}
        icon={<User size={18} />}
        error={errors.profile_name}
      />
      <AuthField
        id="sign-up-email"
        label="USC email"
        name="email"
        type="email"
        required
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="@usc.edu.ph"
        hint="For students currently enrolled as of this A.Y. and active faculty with an @usc.edu.ph inbox. Used to verify your affiliation and receive review updates."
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
      <AuthFieldWrapper
        id="sign-up-affiliation"
        label="Affiliation"
        error={errors.affiliation}
      >
        <select
          id="sign-up-affiliation"
          name="affiliation"
          required
          value={input.affiliation}
          onChange={(event) => {
            const affiliation = event.target
              .value as RegistrationFormInput["affiliation"];
            setInput((current) => ({ ...current, affiliation }));
            if (errors.affiliation) {
              setErrors((current) => ({ ...current, affiliation: undefined }));
            }
          }}
          aria-invalid={Boolean(errors.affiliation)}
          aria-describedby={getAuthDescribedBy(
            "sign-up-affiliation",
            errors.affiliation,
          )}
          className={getAuthControlClassName(
            Boolean(errors.affiliation),
            `appearance-none pr-10 ${
              input.affiliation
                ? "text-[var(--color-text)]"
                : "text-[var(--color-placeholder)]"
            }`,
          )}
        >
          <option
            value=""
            className="bg-[var(--color-surface)] text-[var(--color-text)]"
          >
            Select your USC affiliation
          </option>
          <option
            value="student"
            className="bg-[var(--color-surface)] text-[var(--color-text)]"
          >
            Student
          </option>
          <option
            value="professor"
            className="bg-[var(--color-surface)] text-[var(--color-text)]"
          >
            Professor / Faculty
          </option>
          <option
            value="alumni"
            className="bg-[var(--color-surface)] text-[var(--color-text)]"
          >
            Alumni
          </option>
        </select>
        <ChevronDown
          aria-hidden
          size={18}
          className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[var(--color-placeholder)]"
        />
      </AuthFieldWrapper>
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <PasswordField
            id="sign-up-password"
            label="Password"
            name="password"
            required
            autoComplete="new-password"
            placeholder="Create password"
            describedByIds={["sign-up-password-strength"]}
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
          <PasswordField
            id="sign-up-confirm-password"
            label="Confirm password"
            name="confirm_password"
            required
            autoComplete="new-password"
            placeholder="Repeat password"
            describedByIds={
              input.confirm_password.length > 0
                ? ["sign-up-password-match"]
                : undefined
            }
            value={input.confirm_password}
            onChange={(event) => {
              const confirm_password = event.target.value;
              setInput((current) => ({ ...current, confirm_password }));
              if (errors.confirm_password) {
                setErrors((current) => ({
                  ...current,
                  confirm_password: undefined,
                }));
              }
            }}
            error={errors.confirm_password}
          />
        </div>
        <PasswordStrength
          id="sign-up-password-strength"
          matchId="sign-up-password-match"
          password={input.password}
          confirmPassword={input.confirm_password}
        />
      </div>

      {serviceError ? (
        <div className="rounded-lg border border-[var(--color-chip-red-bd)] bg-[var(--color-chip-red-bg)] px-3.5 py-3 text-sm text-[var(--color-danger-text)]">
          <p role="alert">{serviceError.message}</p>
          {serviceError.code === "EMAIL_ALREADY_REGISTERED" ? (
            <Link
              href="/login"
              className="mt-1.5 inline-flex min-h-11 items-center rounded-md px-1 font-semibold text-[var(--color-brand-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
            >
              Go to Log In
            </Link>
          ) : null}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-1 min-h-12 w-full cursor-pointer rounded-lg bg-[var(--color-brand)] px-6 text-base font-semibold text-white transition-[background-color,transform] duration-150 ease-out motion-reduce:transition-none hover:bg-[color-mix(in_oklch,var(--color-brand),black_12%)] motion-safe:enabled:active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)] disabled:cursor-wait disabled:opacity-75"
      >
        {pending ? "Creating account..." : "Create Account"}
      </button>

      <p className="text-center text-xs leading-relaxed text-[var(--color-text-muted)]">
        Can&apos;t sign in or don&apos;t have access to your USC email? Reach
        out to{" "}
        <a
          href="mailto:24103175@usc.edu.ph"
          className="font-semibold text-[var(--color-brand-text)] hover:underline"
        >
          24103175@usc.edu.ph
        </a>
        .
      </p>
    </form>
  );
}
