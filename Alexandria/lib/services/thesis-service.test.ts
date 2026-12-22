import { headers } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminClient } from "../supabase/admin";
import { getCurrentUser } from "./auth-service";
import { querySchoolBrowseYears, querySchoolTheses } from "./school-thesis-browse";
import { getFilterOptions, getTheses, getThesisById } from "./thesis-service";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("../supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("./auth-service", () => ({ getCurrentUser: vi.fn() }));
vi.mock("./school-thesis-browse", async (importOriginal) => ({
  ...await importOriginal<typeof import("./school-thesis-browse")>(),
  querySchoolTheses: vi.fn(),
  querySchoolBrowseYears: vi.fn(),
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
    vi.mocked(querySchoolBrowseYears).mockResolvedValue([2026, 2025]);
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
      expect.any(Object), ["completed"], 1, 1, "public_only",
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
      expect.any(Object), ["completed", "in_progress"], 0, 20, "university",
    );
  });

  it("uses guest scope if the signed-in account is deactivated", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: null,
      error: { code: "ACCOUNT_DEACTIVATED", message: "This account is deactivated." },
    });

    await getTheses();

    expect(querySchoolTheses).toHaveBeenCalledExactlyOnceWith(
      expect.any(Object), ["completed"], 0, 20, "public_only",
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

  it("returns CONFIGURATION_REQUIRED if an unreleased completed study is returned to a guest on staging", async () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.mocked(querySchoolTheses).mockResolvedValue({
      rows: [{
        id: 99,
        title: "Unreleased Completed Study",
        year: 2026,
        abstract: "Abstract text",
        research_area: "web_development",
        department: "CS",
        study_type: "thesis",
        review_status: "accepted",
        project_progress: "completed",
        public_released_at: null,
        public_released_by: null,
      }],
      count: 1,
    });

    await expect(getTheses()).resolves.toEqual({
      data: null,
      error: { code: "CONFIGURATION_REQUIRED", message: "Research visibility could not be confirmed." },
    });
  });

  it("sorts student authors before advisers in browse cards and thesis details", async () => {
    const interleavedAuthors = [
      { id: 10, user_id: null, display_name: "Author One", contribution_role: "author" as const, sort_order: 1 },
      { id: 11, user_id: null, display_name: "Adviser One", contribution_role: "adviser" as const, sort_order: 1 },
      { id: 12, user_id: null, display_name: "Author Two", contribution_role: "author" as const, sort_order: 2 },
      { id: 13, user_id: null, display_name: "Adviser Two", contribution_role: "adviser" as const, sort_order: 2 },
      { id: 14, user_id: null, display_name: "Author Null", contribution_role: "author" as const, sort_order: null },
      { id: 15, user_id: null, display_name: "Author Tie", contribution_role: "author" as const, sort_order: 2 },
    ];
    const expectedOrder = [
      "Author One",
      "Author Two",
      "Author Tie",
      "Author Null",
      "Adviser One",
      "Adviser Two",
    ];

    vi.mocked(querySchoolTheses).mockResolvedValue({
      rows: [{
        id: 7,
        title: "Author Ordering Study",
        year: 2026,
        abstract: "Abstract text",
        research_area: "web_development",
        department: "CS",
        study_type: "thesis",
        review_status: "accepted",
        project_progress: "completed",
        public_released_at: "2026-01-01T00:00:00.000Z",
        public_released_by: "admin-id",
        thesis_authors: interleavedAuthors,
        thesis_tags: [],
      }],
      count: 1,
    });

    const browseResult = await getTheses();
    expect(browseResult.error).toBeNull();
    expect(browseResult.data?.[0].authors.map((a) => a.display_name)).toEqual(expectedOrder);

    vi.mocked(createAdminClient).mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: {
                id: 7,
                title: "Author Ordering Study",
                review_status: "accepted",
                project_progress: "completed",
                proposal_approved_on: null,
                submitted_by_user_id: null,
                year: 2026,
                abstract: "Abstract text",
                department: "CS",
                research_area: "web_development",
                publication_date: null,
                publication_link: null,
                deployment_link: null,
                conference: null,
                recommendations: null,
                lessons_learned: null,
                study_type: "thesis",
                thesis_authors: interleavedAuthors,
                thesis_tags: [],
                thesis_files: [],
                thesis_media: [],
              },
              error: null,
            }),
          })),
        })),
      })),
    } as unknown as ReturnType<typeof createAdminClient>);

    const detailResult = await getThesisById(7);
    expect(detailResult.error).toBeNull();
    expect(detailResult.data?.authors.map((a) => a.display_name)).toEqual(expectedOrder);
  });

  it("queries school browse years in both staging and production modes", async () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    const stagingYears = await getFilterOptions();
    expect(stagingYears.error).toBeNull();
    expect(stagingYears.data?.years).toEqual([2026, 2025]);
    expect(querySchoolBrowseYears).toHaveBeenCalledWith(["completed"], "public_only");

    vi.mocked(querySchoolBrowseYears).mockClear();
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_prod_db");
    const prodYears = await getFilterOptions();
    expect(prodYears.error).toBeNull();
    expect(prodYears.data?.years).toEqual([2026, 2025]);
    expect(querySchoolBrowseYears).toHaveBeenCalledWith(["completed"], "public_only");
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
