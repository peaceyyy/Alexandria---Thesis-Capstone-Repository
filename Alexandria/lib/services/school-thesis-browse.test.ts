import { headers } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatResolvedBackendLog,
  formatStartupBackendLog,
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

  it("still allows alexandria-staging.dcism.org in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    vi.mocked(headers).mockResolvedValue(new Headers({ host: "alexandria-staging.dcism.org" }));
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(true);

    vi.mocked(headers).mockResolvedValue(
      new Headers({ host: "alexandria-staging.dcism.org:443" }),
    );
    await expect(isSchoolThesisBrowseEnabled()).resolves.toBe(true);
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

  it("reports DCISM Postgres target and write mode at startup without throwing on invalid target", () => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_UPLOAD_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "true");
    vi.stubEnv("DCISM_POSTGRES_HOST", "127.0.0.1");
    vi.stubEnv("DCISM_POSTGRES_PORT", "15432");

    expect(formatStartupBackendLog()).toBe(
      "[alexandria] Startup backend config: DCISM Postgres candidate (target=127.0.0.1:15432, write=enabled, allowLocalhost=true) | Auth: Supabase",
    );

    vi.stubEnv("DCISM_POSTGRES_HOST", "postgres://bad-host");
    expect(formatStartupBackendLog()).toContain("target=invalid (");
  });

  it("explains resolved DCISM Postgres vs host-rejected Supabase fallback", () => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_UPLOAD_ENABLED", "false");
    vi.stubEnv("DCISM_POSTGRES_ALLOW_LOCALHOST", "false");
    vi.stubEnv("NODE_ENV", "development");

    expect(
      formatResolvedBackendLog({ enabled: true, requestHost: "localhost:3000" }),
    ).toBe(
      "[alexandria] Active thesis backend: DCISM Postgres (requestHost=localhost:3000, target=localhost:5432, write=read-only) | Auth: Supabase",
    );

    expect(
      formatResolvedBackendLog({ enabled: false, requestHost: "localhost:3000" }),
    ).toBe(
      "[alexandria] Active thesis backend: Supabase (DCISM_POSTGRES_BROWSE_ENABLED=true, but requestHost=localhost:3000 is not allowed; allowLocalhost=false, NODE_ENV=development) | Auth: Supabase",
    );
  });
});
