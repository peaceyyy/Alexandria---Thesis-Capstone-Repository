import { headers } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminClient } from "../supabase/admin";
import { getCurrentUser } from "./auth-service";
import { querySchoolTheses } from "./school-thesis-browse";
import { getTheses } from "./thesis-service";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("../supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("./auth-service", () => ({ getCurrentUser: vi.fn() }));
vi.mock("./school-thesis-browse", async (importOriginal) => ({
  ...await importOriginal<typeof import("./school-thesis-browse")>(),
  querySchoolTheses: vi.fn(),
}));

describe("DCISM thesis browse", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", "true");
    vi.stubEnv("DCISM_POSTGRES_ALLOWED_HOSTS", "alexandria-staging.dcism.org");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.mocked(headers).mockResolvedValue(new Headers({
      host: "alexandria-staging.dcism.org",
    }));
    vi.mocked(getCurrentUser).mockResolvedValue({ data: null, error: null });
    vi.mocked(querySchoolTheses).mockResolvedValue({ rows: [], count: 0 });
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([
    { enabled: "false", host: "alexandria-staging.dcism.org" },
    { enabled: "true", host: "dcism-alexandria.gdgoc.tech" },
  ])("uses Supabase with flag $enabled on $host", async ({ enabled, host }) => {
    vi.stubEnv("DCISM_POSTGRES_BROWSE_ENABLED", enabled);
    vi.mocked(headers).mockResolvedValue(new Headers({
      host,
      "x-forwarded-host": "alexandria-staging.dcism.org",
    }));
    vi.mocked(createAdminClient).mockImplementation(() => {
      throw new Error("Supabase browse selected");
    });

    await getTheses();

    expect(createAdminClient).toHaveBeenCalledOnce();
    expect(querySchoolTheses).not.toHaveBeenCalled();
  });

  it("uses completed-only scope and keeps the scratch count on an empty page", async () => {
    vi.mocked(querySchoolTheses).mockResolvedValue({ rows: [], count: 1 });

    await expect(getTheses({ page: 2, limit: 1 })).resolves.toEqual({
      data: [],
      error: null,
      meta: { total_count: 1, page: 2, limit: 1 },
    });

    expect(querySchoolTheses).toHaveBeenCalledExactlyOnceWith(
      expect.any(Object), ["completed"], 1, 1,
    );
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("includes accepted work in progress for an active member", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: {
        id: "member-id",
        email: "member@usc.edu.ph",
        profile_name: "Member",
        usc_id: null,
        role: "member",
        affiliation: "student",
        created_at: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    });

    await getTheses();

    expect(querySchoolTheses).toHaveBeenCalledExactlyOnceWith(
      expect.any(Object), ["completed", "in_progress"], 0, 20,
    );
  });

  it("uses guest scope if the signed-in account is deactivated", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: null,
      error: { code: "ACCOUNT_DEACTIVATED", message: "This account is deactivated." },
    });

    await getTheses();

    expect(querySchoolTheses).toHaveBeenCalledExactlyOnceWith(
      expect.any(Object), ["completed"], 0, 20,
    );
  });

  it("returns a generic error if the scratch query fails", async () => {
    vi.mocked(querySchoolTheses).mockRejectedValue(new Error("connection details"));

    await expect(getTheses()).resolves.toEqual({
      data: null,
      error: { code: "DATABASE_ERROR", message: "Research results could not be loaded." },
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
