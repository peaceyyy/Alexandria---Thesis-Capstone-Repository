import { headers } from "next/headers";
import { cache } from "react";
import type {
  RegisterResult,
  ResendVerificationResult,
} from "../auth/auth-contract";
import {
  isStrongPassword,
  isUscEmail,
  isValidAffiliation,
  normalizeEmail,
} from "../auth/auth-validation";
import { createClient } from "../supabase/server";
import { err, makeError, ok } from "./result";
import type { CurrentUser, RegisterPayload, ServiceResult } from "./types";

const SAFE_HOST_PATTERN =
  /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+(\.[a-z0-9-]+)+)(:\d{1,5})?$/i;

function isLoopbackHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("[::1]")
  );
}

/**
 * Resolves the active app origin from request headers (or NEXT_PUBLIC_SITE_URL)
 * and builds an exact callback URL without query strings so Supabase templates
 * using `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` stay valid.
 */
async function resolveAuthCallbackUrl(path = "/auth/confirm"): Promise<string | undefined> {
  try {
    const headerStore = await headers();
    const rawHost =
      headerStore.get("x-forwarded-host") ?? headerStore.get("host");
    const host = rawHost?.split(",")[0]?.trim();

    if (host && SAFE_HOST_PATTERN.test(host)) {
      const rawProto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
      const proto =
        rawProto === "http" || rawProto === "https"
          ? rawProto
          : isLoopbackHost(host)
            ? "http"
            : "https";
      return `${proto}://${host}${path}`;
    }
  } catch {
    // Unit tests or non-request callers fall through to env fallback below.
  }

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredSiteUrl) {
    try {
      const parsed = new URL(configuredSiteUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return `${parsed.origin}${path}`;
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Returns true if the email ends with one of the allowed domains.
 * Used by: registerMember() guard, registration form pre-validation.
 */
export function isAllowedEmailDomain(email: string, allowedDomains: string[]): boolean {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }
  return allowedDomains.some((domain) => domain.toLowerCase() === parts[1]);
}

/**
 * Returns true if role is "admin" | "moderator" | "member", false otherwise.
 * Used by: updateUserRole() guard.
 */
export function assertValidRole(role: string): role is "admin" | "moderator" | "member" {
  return ["admin", "moderator", "member"].includes(role);
}

/**
 * Server service: registerMember()
 * Creates a Supabase Auth user and supplies profile metadata.
 * The on_auth_user_created database trigger owns the public.users insert.
 * Validates USC email domain, affiliation, name, and password strength.
 * Used by: Register page.
 */
export async function registerMember(
  payload: RegisterPayload,
): Promise<ServiceResult<RegisterResult>> {
  const email = normalizeEmail(payload.email);
  const profileName = payload.profile_name.trim();

  if (profileName.length < 2) {
    return err(makeError("VALIDATION_FAILED", "Enter your full name."));
  }

  if (!isUscEmail(email) || !isAllowedEmailDomain(email, ["usc.edu.ph"])) {
    return err(
      makeError("INVALID_EMAIL_DOMAIN", "Use your @usc.edu.ph email address."),
    );
  }

  if (!isValidAffiliation(payload.affiliation)) {
    return err(
      makeError("VALIDATION_FAILED", "Select your USC affiliation."),
    );
  }

  if (!isStrongPassword(payload.password)) {
    return err(
      makeError(
        "VALIDATION_FAILED",
        "Password must meet all strength requirements.",
      ),
    );
  }

  const emailRedirectTo = await resolveAuthCallbackUrl("/auth/confirm");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: payload.password,
    options: {
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
      data: {
        profile_name: profileName,
        display_name: profileName,
        affiliation: payload.affiliation,
      },
    },
  });

  if (error) {
    if (error.code === "user_already_exists") {
      return err(
        makeError(
          "EMAIL_ALREADY_REGISTERED",
          "An account with this @usc.edu.ph email already exists. Log in instead.",
        ),
      );
    }

    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return err(
        makeError(
          "RATE_LIMITED",
          "Too many verification emails requested. Wait a moment and try again.",
        ),
      );
    }

    if (error.code === "weak_password") {
      return err(
        makeError(
          "VALIDATION_FAILED",
          "Password must meet all strength requirements.",
        ),
      );
    }

    return err(makeError("SUPABASE_ERROR", error.message || "Registration failed."));
  }

  if (!data.user) {
    return err(makeError("SUPABASE_ERROR", "Registration failed."));
  }

  // Supabase Auth returns an obfuscated user with empty identities (and sends no email)
  // when Confirm Email is enabled and the email is already confirmed.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return err(
      makeError(
        "EMAIL_ALREADY_REGISTERED",
        "An account with this @usc.edu.ph email already exists. Log in instead.",
      ),
    );
  }

  return ok({
    id: data.user.id,
    email,
    requiresEmailVerification: !data.session,
  });
}

/**
 * Server service: resendVerificationEmail()
 * Requests a new signup confirmation email for an unverified @usc.edu.ph account.
 */
export async function resendVerificationEmail(
  rawEmail: string,
): Promise<ServiceResult<ResendVerificationResult>> {
  const email = normalizeEmail(rawEmail);
  if (!isUscEmail(email)) {
    return err(
      makeError("INVALID_EMAIL_DOMAIN", "Use your @usc.edu.ph email address."),
    );
  }

  const emailRedirectTo = await resolveAuthCallbackUrl("/auth/confirm");
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: emailRedirectTo ? { emailRedirectTo } : undefined,
  });

  if (error) {
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return err(
        makeError(
          "RATE_LIMITED",
          "Please wait a minute before requesting another verification email.",
        ),
      );
    }

    return err(
      makeError(
        "SUPABASE_ERROR",
        error.message || "Could not resend the verification email.",
      ),
    );
  }

  return ok({ email });
}

/**
 * Server service: login()
 * Signs in with email and password via Supabase Auth.
 * Returns the active session (handled internally by Supabase SDK).
 * Used by: Login page.
 */
export async function login(
  rawEmail: string,
  password: string,
): Promise<ServiceResult<CurrentUser>> {
  const email = normalizeEmail(rawEmail);
  if (!isUscEmail(email)) {
    return err(
      makeError("INVALID_EMAIL_DOMAIN", "Use your @usc.edu.ph email address."),
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    if (error?.code === "user_banned") {
      return err(
        makeError(
          "ACCOUNT_DEACTIVATED",
          "This account is deactivated. Contact an administrator to restore access.",
        ),
      );
    }

    if (error?.code === "email_not_confirmed") {
      return err(
        makeError(
          "EMAIL_NOT_CONFIRMED",
          "Verify your @usc.edu.ph email before logging in. Check your inbox or request a new verification link.",
        ),
      );
    }

    if (error?.code === "invalid_credentials") {
      return err(
        makeError("UNAUTHENTICATED", "Incorrect USC email or password."),
      );
    }

    return err(makeError("UNAUTHENTICATED", error?.message || "Login failed"));
  }

  const userResult = await getCurrentUser();
  if (userResult.error || !userResult.data) {
    return err(userResult.error || makeError("NOT_FOUND", "User profile not found"));
  }

  return ok(userResult.data);
}

/**
 * Server service: logout()
 * Signs the current user out and invalidates the Supabase session.
 * Used by: Navigation / user menu.
 */
export async function logout(): Promise<ServiceResult<null>> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  
  if (error) {
    return err(makeError("SUPABASE_ERROR", error.message));
  }
  
  return ok(null);
}

/**
 * (No route — reads active Supabase session)
 * Returns the currently authenticated user's profile from public.users.
 * Returns null in data if no active session.
 * Used by: All protected layouts, navigation auth state, role guards.
 */
async function resolveCurrentUser(): Promise<ServiceResult<CurrentUser | null>> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    // Expected behavior for guests: Supabase returns AuthSessionMissingError when no session exists.
    return ok(null); // No active session
  }

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select(
      "id, email, profile_name, role, affiliation, created_at, deactivated_at",
    )
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return err(makeError("NOT_FOUND", "Profile not found for authenticated user"));
  }

  if (profile.deactivated_at) {
    await supabase.auth.signOut({ scope: "local" });
    return err(
      makeError(
        "ACCOUNT_DEACTIVATED",
        "This account is deactivated. Contact an administrator to restore access.",
      ),
    );
  }

  const currentUser: CurrentUser = {
    id: profile.id,
    email: profile.email,
    profile_name: profile.profile_name,
    // Omit usc_id from hot-path profile selects to minimize student ID exposure while keeping the DB column nullable.
    usc_id: null,
    role: profile.role,
    affiliation: profile.affiliation,
    created_at: profile.created_at,
  };

  return ok(currentUser);
}

/** Request-memoized active principal used by layouts, services, and actions. */
export const getCurrentUser = cache(resolveCurrentUser);
