import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/services/auth-service";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostVerifyPath, withVerifiedFlag } from "./auth-routing";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "email",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
]);

function buildRedirectUrl(request: NextRequest, relativePath: string): URL {
  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();

  if (process.env.NODE_ENV !== "development" && forwardedHost) {
    const proto =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : "https";
    return new URL(relativePath, `${proto}://${forwardedHost}`);
  }

  return new URL(relativePath, requestUrl.origin);
}

function redirectToError(request: NextRequest, reason: string): NextResponse {
  const errorPath = `/verify-error?reason=${encodeURIComponent(reason)}`;
  return NextResponse.redirect(buildRedirectUrl(request, errorPath));
}

async function finalizeAuthenticatedRedirect(
  request: NextRequest,
  nextPath: string,
  otpType: EmailOtpType | null,
): Promise<NextResponse> {
  const userResult = await getCurrentUser();

  if (userResult.error?.code === "ACCOUNT_DEACTIVATED") {
    return NextResponse.redirect(
      buildRedirectUrl(request, "/login?reason=account-deactivated"),
    );
  }

  if (userResult.error || !userResult.data) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
    return redirectToError(request, "profile_missing");
  }

  const destination =
    otpType === "recovery" ? nextPath : withVerifiedFlag(nextPath);
  return NextResponse.redirect(buildRedirectUrl(request, destination));
}

/**
 * Handles both cross-device `token_hash` email confirmations (`/auth/confirm`)
 * and PKCE `?code=` callbacks (`/auth/callback`) before checking live account status.
 */
export async function handleAuthVerificationCallback(
  request: NextRequest,
): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const errorParam = searchParams.get("error");
  const errorCode = searchParams.get("error_code");

  if (errorParam) {
    return redirectToError(request, errorCode || "invalid_link");
  }

  const currentOrigin = buildRedirectUrl(request, "/").origin;
  const nextPath = sanitizePostVerifyPath(
    searchParams.get("next"),
    "/home",
    currentOrigin,
  );
  const tokenHash = searchParams.get("token_hash")?.trim();
  const rawType = searchParams.get("type")?.trim() as EmailOtpType | undefined;
  const code = searchParams.get("code")?.trim();

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type: rawType,
      token_hash: tokenHash,
    });

    if (!error) {
      return finalizeAuthenticatedRedirect(request, nextPath, rawType);
    }

    return redirectToError(request, "expired_or_invalid");
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return finalizeAuthenticatedRedirect(request, nextPath, null);
    }

    return redirectToError(request, "pkce_or_expired");
  }

  return redirectToError(request, "missing_token");
}
