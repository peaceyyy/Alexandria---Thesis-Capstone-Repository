const DEFAULT_POSTGRES_HOST = "localhost";
const DEFAULT_POSTGRES_PORT = 5432;

/**
 * Resolve the DCISM PostgreSQL host and port from environment variables.
 * Blank values fall back to localhost:5432; non-empty invalid values throw.
 */
export function getSchoolPostgresTarget(): { host: string; port: number } {
  const rawHost = process.env.DCISM_POSTGRES_HOST?.trim();
  let host = DEFAULT_POSTGRES_HOST;
  if (rawHost) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawHost) || /[\s/]/.test(rawHost)) {
      throw new Error(
        "DCISM_POSTGRES_HOST must be a bare hostname or IP without a protocol or path.",
      );
    }
    host = rawHost;
  }

  const rawPort = process.env.DCISM_POSTGRES_PORT?.trim();
  let port = DEFAULT_POSTGRES_PORT;
  if (rawPort) {
    if (!/^\d+$/.test(rawPort)) {
      throw new Error("DCISM_POSTGRES_PORT must be a base-10 integer between 1 and 65535.");
    }
    const parsedPort = Number(rawPort);
    if (!Number.isSafeInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error("DCISM_POSTGRES_PORT must be a base-10 integer between 1 and 65535.");
    }
    port = parsedPort;
  }

  return { host, port };
}

function getSafeTargetSummary(): string {
  try {
    const { host, port } = getSchoolPostgresTarget();
    return `${host}:${port}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid target";
    return `invalid (${message})`;
  }
}

/**
 * Summarize the static backend configuration at server startup without exposing secrets.
 */
export function formatStartupBackendLog(): string {
  const browseEnabled = process.env.DCISM_POSTGRES_BROWSE_ENABLED === "true";
  if (!browseEnabled) {
    const flag = process.env.DCISM_POSTGRES_BROWSE_ENABLED?.trim() || "unset";
    return `[alexandria] Startup backend config: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=${flag}) | Auth: Supabase`;
  }

  const writeMode =
    process.env.DCISM_POSTGRES_UPLOAD_ENABLED === "true" ? "enabled" : "read-only";
  const allowLocalhost = process.env.DCISM_POSTGRES_ALLOW_LOCALHOST === "true";
  const target = getSafeTargetSummary();

  return `[alexandria] Startup backend config: DCISM Postgres candidate (target=${target}, write=${writeMode}, allowLocalhost=${allowLocalhost}) | Auth: Supabase`;
}

/**
 * Summarize the resolved per-host thesis backend decision without exposing secrets.
 */
export function formatResolvedBackendLog({
  enabled,
  requestHost,
}: {
  enabled: boolean;
  requestHost: string | null;
}): string {
  if (enabled) {
    const writeMode =
      process.env.DCISM_POSTGRES_UPLOAD_ENABLED === "true" ? "enabled" : "read-only";
    const target = getSafeTargetSummary();
    return `[alexandria] Active thesis backend: DCISM Postgres (requestHost=${requestHost ?? "unknown"}, target=${target}, write=${writeMode}) | Auth: Supabase`;
  }

  const browseFlag = process.env.DCISM_POSTGRES_BROWSE_ENABLED;
  if (browseFlag === "true") {
    const allowLocalhost = process.env.DCISM_POSTGRES_ALLOW_LOCALHOST === "true";
    return `[alexandria] Active thesis backend: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=true, but requestHost=${requestHost ?? "missing"} is not allowed; allowLocalhost=${allowLocalhost}, NODE_ENV=${process.env.NODE_ENV ?? "unset"}) | Auth: Supabase`;
  }

  return `[alexandria] Active thesis backend: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=${browseFlag?.trim() || "unset"}) | Auth: Supabase`;
}
