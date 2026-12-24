const DEFAULT_POSTGRES_HOST = "localhost";
const DEFAULT_POSTGRES_PORT = 5432;
const BARE_DNS_HOSTNAME_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
const POSTGRES_SCHEMA_PATTERN = /^[a-z_][a-z0-9_]*$/;
const RESERVED_POSTGRES_SCHEMAS = new Set([
  "pg_catalog",
  "information_schema",
  "auth",
  "storage",
  "public",
]);

export const SCHOOL_TABLES = [
  "theses",
  "thesis_authors",
  "thesis_tags",
  "thesis_files",
  "thesis_review_comments",
  "thesis_audits",
] as const;

export type SchoolTableName = (typeof SCHOOL_TABLES)[number];

/**
 * Resolve the allowed HTTP Host values for DCISM PostgreSQL routing.
 * Returns [] when unset/blank (fail closed) and throws on any invalid hostname entry.
 */
export function getSchoolPostgresAllowedHosts(): string[] {
  const raw = process.env.DCISM_POSTGRES_ALLOWED_HOSTS?.trim();
  if (!raw) {
    return [];
  }

  const hosts: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const host = part.trim().toLowerCase();
    if (!host) {
      continue;
    }
    if (!BARE_DNS_HOSTNAME_PATTERN.test(host)) {
      throw new Error(
        `DCISM_POSTGRES_ALLOWED_HOSTS contains an invalid hostname "${part.trim()}". Use bare DNS hostnames without protocol, port, path, spaces, or wildcards.`,
      );
    }
    if (!seen.has(host)) {
      seen.add(host);
      hosts.push(host);
    }
  }

  return hosts;
}

/**
 * Resolve the target PostgreSQL schema name for DCISM queries.
 * Throws if unset, blank, malformed, longer than 63 characters, or reserved.
 */
export function getSchoolPostgresSchema(): string {
  const schema = process.env.DCISM_POSTGRES_SCHEMA?.trim();
  if (!schema) {
    throw new Error("DCISM_POSTGRES_SCHEMA is required when DCISM PostgreSQL is enabled.");
  }
  if (schema.length > 63 || !POSTGRES_SCHEMA_PATTERN.test(schema)) {
    throw new Error(
      "DCISM_POSTGRES_SCHEMA must match /^[a-z_][a-z0-9_]*$/ and be at most 63 characters.",
    );
  }
  if (RESERVED_POSTGRES_SCHEMAS.has(schema)) {
    throw new Error(`DCISM_POSTGRES_SCHEMA cannot be reserved schema "${schema}".`);
  }
  return schema;
}

/**
 * Return the schema-qualified table identifier for postgres.js `sql(...)`.
 */
export function getSchoolTableIdentifier(table: SchoolTableName): string {
  return `${getSchoolPostgresSchema()}.${table}`;
}

/**
 * Build the PostgreSQL application_name scoped to the configured schema and pool role.
 */
export function getSchoolPostgresApplicationName(role: "browse" | "upload"): string {
  return `alexandria-${getSchoolPostgresSchema()}-${role}`.slice(0, 63);
}

/**
 * Return true only for the staging environment so visual cues never appear in production.
 */
export function isStagingEnvironment(): boolean {
  const appEnv = process.env.APP_ENV?.trim().toLowerCase();
  if (appEnv === "staging") return true;
  if (appEnv === "production") return false;
  return process.env.DCISM_POSTGRES_SCHEMA?.trim() === "alexandria_scratch";
}

const PUBLIC_RELEASE_SCHEMAS = new Set(["alexandria_scratch", "alexandria_prod_db"]);

/** The public-release columns are deployed on the staging scratch and production schemas. */
export function isSchoolPublicReleaseEnabled(): boolean {
  const schema = process.env.DCISM_POSTGRES_SCHEMA?.trim();
  if (!schema || !PUBLIC_RELEASE_SCHEMAS.has(schema)) {
    return false;
  }
  // Prevent cross-wiring between staging and production environments.
  return schema === "alexandria_scratch"
    ? isStagingEnvironment()
    : !isStagingEnvironment();
}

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

function getSafeSchemaSummary(): string {
  try {
    return getSchoolPostgresSchema();
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid schema";
    return `invalid (${message})`;
  }
}

function getSafeAllowedHostsSummary(): string {
  try {
    const allowedHosts = getSchoolPostgresAllowedHosts();
    return allowedHosts.length > 0 ? allowedHosts.join(",") : "none";
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid allowed hosts";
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
  const schema = getSafeSchemaSummary();
  const allowedHosts = getSafeAllowedHostsSummary();

  return `[alexandria] Startup backend config: DCISM Postgres candidate (target=${target}, schema=${schema}, allowedHosts=${allowedHosts}, write=${writeMode}, allowLocalhost=${allowLocalhost}) | Auth: Supabase`;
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
    const schema = getSafeSchemaSummary();
    const allowedHosts = getSafeAllowedHostsSummary();
    return `[alexandria] Active thesis backend: DCISM Postgres (requestHost=${requestHost ?? "unknown"}, target=${target}, schema=${schema}, allowedHosts=${allowedHosts}, write=${writeMode}) | Auth: Supabase`;
  }

  const browseFlag = process.env.DCISM_POSTGRES_BROWSE_ENABLED;
  if (browseFlag === "true") {
    const allowLocalhost = process.env.DCISM_POSTGRES_ALLOW_LOCALHOST === "true";
    const schema = getSafeSchemaSummary();
    const allowedHosts = getSafeAllowedHostsSummary();
    return `[alexandria] Active thesis backend: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=true, but requestHost=${requestHost ?? "missing"} is not allowed; schema=${schema}, allowedHosts=${allowedHosts}, allowLocalhost=${allowLocalhost}, NODE_ENV=${process.env.NODE_ENV ?? "unset"}) | Auth: Supabase`;
  }

  return `[alexandria] Active thesis backend: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=${browseFlag?.trim() || "unset"}) | Auth: Supabase`;
}
