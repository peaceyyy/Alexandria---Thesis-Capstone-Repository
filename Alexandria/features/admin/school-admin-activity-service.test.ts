import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireRole } from "@/lib/services/_guards";
import { makeError } from "@/lib/services/result";
import { listSchoolAdminActivity } from "@/lib/services/school-admin-activity-service";
import {
  getSchoolWritePool,
  isSchoolThesisUploadEnabled,
} from "@/lib/services/school-thesis-upload-config";
import { loadSupabaseUserNames } from "@/lib/services/school-user-names";

vi.mock("@/lib/services/_guards", () => ({
  requireRole: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-upload-config", () => ({
  isSchoolThesisUploadEnabled: vi.fn(),
  getSchoolWritePool: vi.fn(),
}));

vi.mock("@/lib/services/school-user-names", () => ({
  loadSupabaseUserNames: vi.fn(),
}));

type SqlFragment = { __fragment: true; text: string };

function createMockSql(rowsToReturn: unknown[]) {
  const capturedQueries: Array<{ text: string; params: unknown[] }> = [];

  const sql = (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (typeof strings === "string") {
      return { __fragment: true, text: strings } satisfies SqlFragment;
    }
    const params: unknown[] = [];
    const text = strings.reduce((acc, chunk, index) => {
      if (index >= values.length) return acc + chunk;
      const value = values[index];
      if (value && typeof value === "object" && "__fragment" in value) {
        return acc + chunk + (value as SqlFragment).text;
      }
      params.push(value);
      return `${acc}${chunk}$${params.length}`;
    }, "");

    if (strings.some((chunk) => chunk.includes("WITH filtered AS"))) {
      capturedQueries.push({ text, params });
      return Promise.resolve(rowsToReturn);
    }

    return { __fragment: true, text } satisfies SqlFragment;
  };

  return { sql, capturedQueries };
}

describe("listSchoolAdminActivity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.stubEnv("APP_ENV", "staging");
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(true);
    vi.mocked(requireRole).mockResolvedValue({
      id: "admin-1",
      email: "admin@usc.edu.ph",
      profile_name: "Admin User",
      usc_id: 10001,
      role: "admin",
      affiliation: "professor",
      created_at: "2026-12-01T00:00:00.000Z",
    });
    vi.mocked(loadSupabaseUserNames).mockResolvedValue(new Map());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns NOT_FOUND when school thesis upload mode is disabled", async () => {
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(false);

    const result = await listSchoolAdminActivity();

    expect(result).toEqual({
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "School activity history is not enabled.",
      },
    });
  });

  it("returns FORBIDDEN when requireRole rejects non-staff users", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      makeError("FORBIDDEN", "You do not have the required role to perform this action."),
    );

    const result = await listSchoolAdminActivity();

    expect(result).toEqual({
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "You do not have the required role to perform this action.",
      },
    });
  });

  it("normalizes page and limit bounds and returns hydrated activity items", async () => {
    const { sql, capturedQueries } = createMockSql([
      {
        total_count: "2",
        items: [
          {
            id: "10",
            thesis_id: "77",
            thesis_title: "Graph Indexing",
            changed_by_user_id: "user-1",
            event: "comment_added",
            change_description: "Added review feedback on abstract.",
            occurred_at: "2026-12-14T02:00:00.000Z",
          },
          {
            id: "9",
            thesis_id: "76",
            thesis_title: null,
            changed_by_user_id: "unknown-id",
            event: "status_changed",
            change_description: null,
            occurred_at: "2026-12-13T18:00:00.000Z",
          },
          {
            id: "0",
            thesis_id: "76",
            thesis_title: "Invalid ID Row",
            changed_by_user_id: "user-1",
            event: "submitted",
            change_description: "Should be skipped",
            occurred_at: "2026-12-13T17:00:00.000Z",
          },
        ],
      },
    ]);
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);
    vi.mocked(loadSupabaseUserNames).mockResolvedValue(
      new Map([["user-1", "Grace Hopper"]]),
    );

    const result = await listSchoolAdminActivity({ page: 0, limit: 250 });

    expect(result.error).toBeNull();
    if (result.error !== null) {
      throw new Error(result.error.message);
    }
    expect(result.meta).toEqual({
      page: 1,
      limit: 100,
      total_count: 2,
    });
    expect(result.data).toEqual([
      {
        id: 10,
        thesisId: 77,
        thesisTitle: "Graph Indexing",
        actorName: "Grace Hopper",
        event: "comment_added",
        description: "Added review feedback on abstract.",
        occurredAt: "2026-12-14T02:00:00.000Z",
      },
      {
        id: 9,
        thesisId: 76,
        thesisTitle: "Untitled thesis",
        actorName: "Unknown user",
        event: "status_changed",
        description: "Thesis activity recorded.",
        occurredAt: "2026-12-13T18:00:00.000Z",
      },
    ]);
    expect(capturedQueries[0]?.params).toEqual([100, 0]);
    expect(capturedQueries[0]?.text).not.toContain("WHERE t.review_status <> 'trashed'");
  });

  it("applies default page size 20 and filters trashed theses for moderators", async () => {
    vi.mocked(requireRole).mockResolvedValue({
      id: "mod-1",
      email: "mod@usc.edu.ph",
      profile_name: "Moderator User",
      usc_id: 20002,
      role: "moderator",
      affiliation: "professor",
      created_at: "2026-12-01T00:00:00.000Z",
    });

    const { sql, capturedQueries } = createMockSql([
      {
        total_count: "0",
        items: [],
      },
    ]);
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);

    const result = await listSchoolAdminActivity({ page: 3 });

    expect(result.error).toBeNull();
    if (result.error !== null) {
      throw new Error(result.error.message);
    }
    expect(result.meta).toEqual({
      page: 3,
      limit: 20,
      total_count: 0,
    });
    expect(capturedQueries[0]?.params).toEqual([20, 40]);
    expect(capturedQueries[0]?.text).toContain("WHERE t.review_status <> 'trashed'");
  });

  it("normalizes unexpected database errors into INTERNAL_ERROR", async () => {
    const failingSql = vi.fn().mockRejectedValue(new Error("timeout"));
    vi.mocked(getSchoolWritePool).mockReturnValue(failingSql as never);

    const result = await listSchoolAdminActivity();

    expect(result).toEqual({
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "The activity history could not be loaded.",
      },
    });
  });
});
