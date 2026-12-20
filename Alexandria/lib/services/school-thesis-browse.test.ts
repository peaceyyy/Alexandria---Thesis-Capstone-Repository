import { headers } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatResolvedBackendLog,
  formatStartupBackendLog,
  getSchoolPostgresAllowedHosts,
  getSchoolPostgresApplicationName,
  getSchoolPostgresSchema,
  getSchoolTableIdentifier,
} from "./school-postgres-config";
import {
  getSchoolPostgresTarget,
  isSchoolThesisBrowseEnabled,
} from "./school-thesis-browse";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

describe("isSchoolThesisBrowseEnabled", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "alexandria-staging.dcism.org");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects localhost and 127.0.0.1 in production even when DCISM_POSTGRES_ALLOW_LOCALHOST=true", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "true");

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "localhost:3000" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "127.0.0.1:3000" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);
  });

  it("allows allowlisted hosts in production with or without :443", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "DCISM_POSTGRES_ALLOWED_HOSTS",
      "alexandria.dcism.org, alexandria-staging.dcism.org",
    );

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "alexandria-staging.dcism.org" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(true);

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "alexandria.dcism.org:443" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(true);

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "other.dcism.org" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);
  });

  it("fails closed when DCISM_POSTGRES_ALLOWED_HOSTS is unset or blank", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "");
    vi.mocked(headers).mockResolvedValue(new Headers({ host: "alexandria-staging.dcism.org" }));

    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);

    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "   ,  ");
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);
  });

  it("throws fast when DCISM_POSTGRES_ALLOWED_HOSTS contains an invalid entry", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "https://alexandria-staging.dcism.org");
    vi.mocked(headers).mockResolvedValue(new Headers({ host: "alexandria-staging.dcism.org" }));

    await expect(isSchoolThesisBrowseEnabled()).rejects.toThrow(/DCISM_POSTGRES_ALLOWED_HOSTS/);
  });

  it.each([
    "localhost:3000",
    "localhost",
    "127.0.0.1:3000",
    "[::1]:3000",
  ])(
    "allows loopback host %s in non-production when DCISM_POSTGRES_ALLOW_LOCALHOST=true",
    async (host) => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "true");
      vi.mocked(headers).mockResolvedValue(new Headers({ host }));

      await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(true);
    },
  );

  it.each([
    "dcism-alexandria.gdgoc.tech",
    "localhost.evil.com:3000",
    "192.168.1.10:3000",
  ])(
    "rejects non-loopback host %s in non-production even when DCISM_POSTGRES_ALLOW_LOCALHOST=true",
    async (host) => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "true");
      vi.mocked(headers).mockResolvedValue(new Headers({ host }));

      await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);
    },
  );

  it("rejects localhost:3000 in development when DCISM_POSTGRES_ALLOW_LOCALHOST is missing or false", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.mocked(headers).mockResolvedValue(new Headers({ host: "localhost:3000" }));

    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);

    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "false");
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);
  });

  it("returns false when DCISM_POSTGRES_BROWSE_ENABLED is not true", async () => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "false");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "true");

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "alexandria-staging.dcism.org" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "localhost:3000" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(false);
  });
});

describe("getSchoolPostgresTarget", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to localhost:5432 when env overrides are unset or blank", () => {
    expect(getSchoolPostgresTarget()).toEqual({ host: "localhost", port: 5432 });

    vi.stubEnv("DCISM_POSTGRES_HOST", "   ");
    vi.stubEnv("DCISM_POSTGRES_PORT", "");
    expect(getSchoolPostgresTarget()).toEqual({ host: "localhost", port: 5432 });
  });

  it("trims and returns valid host and port overrides", () => {
    vi.stubEnv("DCISM_POSTGRES_HOST", " 127.0.0.1 ");
    vi.stubEnv("DCISM_POSTGRES_PORT", " 15432 ");

    expect(getSchoolPostgresTarget()).toEqual({ host: "127.0.0.1", port: 15432 });
  });

  it.each([
    "postgres://127.0.0.1",
    "http://localhost",
    "localhost/alexandria",
    "bad host",
  ])("rejects invalid host %s", (invalidHost) => {
    vi.stubEnv("DCISM_POSTGRES_HOST", invalidHost);

    expect(() => getSchoolPostgresTarget()).toThrow(/DCISM_POSTGRES_HOST/);
  });

  it.each(["abc", "0", "-1", "70000", "15432.5"])(
    "rejects invalid port %s",
    (invalidPort) => {
      vi.stubEnv("DCISM_POSTGRES_PORT", invalidPort);

      expect(() => getSchoolPostgresTarget()).toThrow(/DCISM_POSTGRES_PORT/);
    },
  );
});

describe("getSchoolPostgresAllowedHosts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns an empty array when unset or blank", () => {
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "");
    expect(getSchoolPostgresAllowedHosts()).toEqual([]);

    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "  ,  , ");
    expect(getSchoolPostgresAllowedHosts()).toEqual([]);
  });

  it("parses, lowercases, trims, drops empties, and deduplicates preserving order", () => {
    vi.stubEnv(
      "DCISM_POSTGRES_ALLOWED_HOSTS",
      " Alexandria.DCISM.org , , alexandria-staging.dcism.org, alexandria.dcism.org ",
    );
    expect(getSchoolPostgresAllowedHosts()).toEqual([
      "alexandria.dcism.org",
      "alexandria-staging.dcism.org",
    ]);
  });

  it.each([
    "https://alexandria.dcism.org",
    "alexandria.dcism.org:443",
    "alexandria.dcism.org/path",
    "*.dcism.org",
    "bad host.dcism.org",
    "-leading.dcism.org",
    "trailing-.dcism.org",
  ])("rejects invalid hostname entry %s", (invalidEntry) => {
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", invalidEntry);
    expect(() => getSchoolPostgresAllowedHosts()).toThrow(/DCISM_POSTGRES_ALLOWED_HOSTS/);
  });
});

describe("getSchoolPostgresSchema and identifiers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns valid schema names and builds qualified table identifiers", () => {
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", " alexandria_prod_1 ");
    expect(getSchoolPostgresSchema()).toBe("alexandria_prod_1");
    expect(getSchoolTableIdentifier("theses")).toBe("alexandria_prod_1.theses");
    expect(getSchoolTableIdentifier("thesis_audits")).toBe("alexandria_prod_1.thesis_audits");
    expect(getSchoolPostgresApplicationName("browse")).toBe(
      "alexandria-alexandria_prod_1-browse",
    );
    expect(getSchoolPostgresApplicationName("upload")).toBe(
      "alexandria-alexandria_prod_1-upload",
    );
  });

  it("caps application_name at 63 characters", () => {
    const longSchema = `s_${"a".repeat(61)}`;
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", longSchema);
    expect(getSchoolPostgresApplicationName("browse")).toHaveLength(63);
    expect(getSchoolPostgresApplicationName("upload")).toHaveLength(63);
  });

  it("throws when DCISM_POSTGRES_SCHEMA is missing or blank", () => {
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "");
    expect(() => getSchoolPostgresSchema()).toThrow(
      "DCISM_POSTGRES_SCHEMA is required when DCISM PostgreSQL is enabled.",
    );

    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "   ");
    expect(() => getSchoolPostgresSchema()).toThrow(
      "DCISM_POSTGRES_SCHEMA is required when DCISM PostgreSQL is enabled.",
    );
  });

  it.each([
    "Alexandria",
    "1schema",
    "bad-schema",
    "schema.name",
    "a".repeat(64),
  ])("rejects invalid schema name %s", (invalidSchema) => {
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", invalidSchema);
    expect(() => getSchoolPostgresSchema()).toThrow(/DCISM_POSTGRES_SCHEMA/);
  });

  it.each([
    "pg_catalog",
    "information_schema",
    "auth",
    "storage",
    "public",
  ])("rejects reserved schema %s", (reservedSchema) => {
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", reservedSchema);
    expect(() => getSchoolPostgresSchema()).toThrow(/reserved schema/);
  });
});

describe("backend mode log formatting", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports Supabase at startup when DCISM_POSTGRES_BROWSE_ENABLED is unset or false", () => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "");
    expect(formatStartupBackendLog()).toContain("Startup backend config: Supabase");

    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "false");
    expect(formatStartupBackendLog()).toContain(
      "Startup backend config: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=false)",
    );
  });

  it("reports DCISM Postgres target, schema, allowedHosts, and write mode at startup without throwing on invalid config", () => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_UPLOAD_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "true");
    vi.stubEnv("DCISM_POSTGRES_HOST", "127.0.0.1");
    vi.stubEnv("DCISM_POSTGRES_PORT", "15432");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_prod");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "alexandria.dcism.org");

    expect(formatStartupBackendLog()).toBe(
      "[alexandria] Startup backend config: DCISM Postgres candidate (target=127.0.0.1:15432, schema=alexandria_prod, allowedHosts=alexandria.dcism.org, write=enabled, allowLocalhost=true) | Auth: Supabase",
    );

    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "");
    expect(formatStartupBackendLog()).toContain("allowedHosts=none");

    vi.stubEnv("DCISM_POSTGRES_HOST", "postgres://bad-host");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "public");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "https://bad.example");
    const invalidLog = formatStartupBackendLog();
    expect(invalidLog).toContain("target=invalid (");
    expect(invalidLog).toContain("schema=invalid (");
    expect(invalidLog).toContain("allowedHosts=invalid (");
  });

  it("explains resolved DCISM Postgres vs host-rejected Supabase fallback", () => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_UPLOAD_ENABLED", "false");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "false");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "");
    vi.stubEnv("NODE_ENV", "development");

    expect(
      formatResolvedBackendLog({ enabled: true, requestHost: "localhost:3000" }),
    ).toBe(
      "[alexandria] Active thesis backend: DCISM Postgres (requestHost=localhost:3000, target=localhost:5432, schema=alexandria_scratch, allowedHosts=none, write=read-only) | Auth: Supabase",
    );

    expect(
      formatResolvedBackendLog({ enabled: false, requestHost: "localhost:3000" }),
    ).toBe(
      "[alexandria] Active thesis backend: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=true, but requestHost=localhost:3000 is not allowed; schema=alexandria_scratch, allowedHosts=none, allowLocalhost=false, NODE_ENV=development) | Auth: Supabase",
    );
  });
});
