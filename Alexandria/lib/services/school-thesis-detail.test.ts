import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "./auth-service";
import { getSchoolPool } from "./school-thesis-browse";
import { getSchoolThesisById } from "./school-thesis-detail";
import type { CurrentUser } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("./auth-service", () => ({ getCurrentUser: vi.fn() }));
vi.mock("./school-thesis-browse", () => ({ getSchoolPool: vi.fn() }));

function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: "member-1",
    email: "member@usc.edu.ph",
    profile_name: "Member One",
    usc_id: null,
    role: "member",
    affiliation: "student",
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeSchoolRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    title: "alexandria-qa Completed",
    abstract: "Synthetic record for the Alexandria detail rehearsal.",
    department: "CS",
    year: 2024,
    research_area: "web_development",
    study_type: "thesis",
    review_status: "accepted",
    project_progress: "completed",
    proposal_approved_on: "2024-01-15",
    publication_date: "2024-06-15",
    publication_link: "https://example.invalid/alexandria-qa/completed",
    deployment_link: null,
    conference: "Synthetic QA venue",
    completed_on: "2024-05-15",
    conference_presented_on: "2024-06-15",
    public_released_at: "2024-06-16T00:00:00Z",
    public_released_by: "reviewer-1",
    recommendations: null,
    lessons_learned: null,
    submitted_by_user_id: "owner-1",
    has_primary_file: true,
    thesis_authors: [
      {
        id: 10,
        user_id: null,
        display_name: "Synthetic QA contributor",
        contribution_role: "author",
        sort_order: 1,
      },
    ],
    thesis_tags: [{ tag: "qa-completed" }],
    ...overrides,
  };
}

describe("getSchoolThesisById", () => {
  let queryHandler: () => Promise<unknown>;
  const sqlMock = vi.fn((firstArg: unknown) => {
    if (typeof firstArg === "string") {
      return { identifier: firstArg };
    }
    if (Array.isArray(firstArg) && !/^\s*SELECT\b/i.test(firstArg[0])) return { fragment: firstArg };
    return queryHandler();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.stubEnv("APP_ENV", "staging");
    queryHandler = async () => [];
    vi.mocked(getSchoolPool).mockReturnValue(sqlMock as never);
    vi.mocked(getCurrentUser).mockResolvedValue({ data: null, error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows guests to read released completed detail and school file URLs without leaking storage keys", async () => {
    queryHandler = async () => [{ detail: makeSchoolRow() }];

    const result = await getSchoolThesisById(1);

    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({
      id: 1,
      title: "alexandria-qa Completed",
      file_access: {
        has_primary_file: true,
        preview_path: "/api/school/theses/1/file",
        download_path: "/api/school/theses/1/file?download=1",
        download_requires_auth: false,
      },
      recommendations: null,
      lessons_learned: null,
      deployment_link: null,
      related_theses: [],
      teaser_thumbnail: null,
    });
    expect(JSON.stringify(result.data)).not.toContain("storage_key");
  });

  it("limits unreleased completed detail and PDFs to active members", async () => {
    queryHandler = async () => [{ detail: makeSchoolRow({ public_released_at: null, public_released_by: null }) }];
    expect((await getSchoolThesisById(1)).error?.code).toBe("NOT_FOUND");
    vi.mocked(getCurrentUser).mockResolvedValue({ data: makeUser(), error: null });
    expect((await getSchoolThesisById(1)).data).toMatchObject({ publicReleased: false, file_access: { download_requires_auth: true } });
  });

  it("denies guests access to accepted WIP records", async () => {
    queryHandler = async () => [
      { detail: makeSchoolRow({ id: 2, review_status: "accepted", project_progress: "in_progress" }) },
    ];

    const result = await getSchoolThesisById(2);

    expect(result).toEqual({
      data: null,
      error: { code: "NOT_FOUND", message: "Thesis not found." },
    });
  });

  it("allows active members to read accepted WIP records with school file URLs", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ data: makeUser(), error: null });
    queryHandler = async () => [
      { detail: makeSchoolRow({ id: 2, review_status: "accepted", project_progress: "in_progress" }) },
    ];

    const result = await getSchoolThesisById(2);

    expect(result.error).toBeNull();
    expect(result.data?.file_access).toEqual({
      has_primary_file: true,
      preview_path: "/api/school/theses/2/file",
      download_path: "/api/school/theses/2/file?download=1",
      download_requires_auth: true,
    });
  });

  it("allows owners to preview pending/flagged submissions while keeping download_path null", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: makeUser({ id: "owner-1" }),
      error: null,
    });
    queryHandler = async () => [
      { detail: makeSchoolRow({ id: 3, review_status: "for_review", project_progress: "in_progress" }) },
    ];

    const result = await getSchoolThesisById(3);

    expect(result.error).toBeNull();
    expect(result.data?.file_access).toEqual({
      has_primary_file: true,
      preview_path: "/api/school/theses/3/file",
      download_path: null,
      download_requires_auth: true,
    });
  });

  it("denies moderators access to trashed records while allowing admins", async () => {
    queryHandler = async () => [
      { detail: makeSchoolRow({ id: 5, review_status: "trashed", project_progress: "in_progress" }) },
    ];

    vi.mocked(getCurrentUser).mockResolvedValue({
      data: makeUser({ id: "mod-1", role: "moderator" }),
      error: null,
    });
    await expect(getSchoolThesisById(5)).resolves.toEqual({
      data: null,
      error: { code: "NOT_FOUND", message: "Thesis not found." },
    });

    vi.mocked(getCurrentUser).mockResolvedValue({
      data: makeUser({ id: "admin-1", role: "admin" }),
      error: null,
    });
    const adminResult = await getSchoolThesisById(5);
    expect(adminResult.error).toBeNull();
    expect(adminResult.data?.id).toBe(5);
  });

  it("omits file links when a thesis has no primary PDF row", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ data: makeUser(), error: null });
    queryHandler = async () => [
      {
        detail: makeSchoolRow({
          id: 2,
          review_status: "accepted",
          project_progress: "in_progress",
          has_primary_file: false,
        }),
      },
    ];

    const result = await getSchoolThesisById(2);

    expect(result.error).toBeNull();
    expect(result.data?.file_access).toEqual({
      has_primary_file: false,
      preview_path: null,
      download_path: null,
      download_requires_auth: true,
    });
  });

  it("returns a generic database error when the query fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    queryHandler = async () => {
      throw Object.assign(new Error("password failed"), { code: "28P01" });
    };

    const result = await getSchoolThesisById(1);

    expect(result).toEqual({
      data: null,
      error: { code: "DATABASE_ERROR", message: "Thesis details could not be loaded." },
    });
    consoleSpy.mockRestore();
  });
});
