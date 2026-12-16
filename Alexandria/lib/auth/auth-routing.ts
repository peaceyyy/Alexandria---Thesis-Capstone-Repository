import type { UserRole } from "./auth-contract";

/**
 * Determines where to send a user after successful login based on their role.
 * All roles land on `/home` first and reach staff tools via the shared sidebar.
 */
export function getPostAuthDestination(_role?: UserRole): string {
  return "/home";
}

/**
 * Constrains post-verification redirect targets to safe same-origin relative paths
 * so external open redirects via `?next=` are rejected cleanly.
 */
export function sanitizePostVerifyPath(
  rawNext: string | null | undefined,
  fallback = "/home",
  allowedOrigin?: string,
): string {
  const trimmed = rawNext?.trim();
  if (!trimmed) {
    return fallback;
  }

  // Reject protocol-relative paths (`//evil.com`) and backslash smuggling (`/\evil.com`).
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }

  try {
    if (trimmed.startsWith("/")) {
      const parsed = new URL(trimmed, "http://alexandria.local");
      if (parsed.origin !== "http://alexandria.local") {
        return fallback;
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    if (allowedOrigin) {
      const parsed = new URL(trimmed);
      if (parsed.origin === allowedOrigin) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function withVerifiedFlag(path: string): string {
  const safePath = sanitizePostVerifyPath(path);
  const parsed = new URL(safePath, "http://alexandria.local");
  if (!parsed.searchParams.has("verified")) {
    parsed.searchParams.set("verified", "1");
  }
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
