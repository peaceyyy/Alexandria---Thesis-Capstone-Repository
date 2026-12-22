import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireRole } from "@/lib/services/_guards";
import { makeError } from "@/lib/services/result";
import { getSchoolAdminDashboardSnapshot } from "@/lib/services/school-admin-dashboard-service";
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
  const capturedQueries: string[] = [];

  const sql = (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (typeof strings === "string") {
      return { __fragment: true, text: strings } satisfies SqlFragment;
    }
    const text = strings.reduce((acc, chunk, index) => {
      if (index >= values.length) return acc + chunk;
      const value = values[index];
      const rendered =
        value && typeof value === "object" && "__fragment" in value
          ? (value as SqlFragment).text
          : `$${index + 1}`;
      return acc + chunk + rendered;
    }, "");

    if (strings.some((chunk) => chunk.includes("SELECT"))) {
      capturedQueries.push(text);
      return Promise.resolve(rowsToReturn);
    }

    return { __fragment: true, text } satisfies SqlFragment;
  };

  return { sql, capturedQueries };
}

describe("getSchoolAdminDashboardSnapshot", () => {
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

    const result = await getSchoolAdminDashboardSnapshot();

    expect(result).toEqual({
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "School admin dashboard is not enabled.",
      },
    });
    expect(requireRole).not.toHaveBeenCalled();
  });

  it("returns FORBIDDEN when requireRole rejects non-staff users", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      makeError("FORBIDDEN", "You do not have the required role to perform this action."),
    );

    const result = await getSchoolAdminDashboardSnapshot();

    expect(result).toEqual({
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "You do not have the required role to perform this action.",
      },
    });
  });

  it("returns metrics, department totals, empty recent_uploads, and hydrated recent activity for admins", async () => {
    const { sql, capturedQueries } = createMockSql([
      {
        total_research: "14",
        pending_docs: "5",
        research_by_department: [
          { department: "CS", count: 8 },
          { department: "IT", count: "6" },
          { department: "   ", count: 2 },
        ],
        recent_activity: [
          {
            id: "101",
            thesis_id: "42",
            thesis_title: "Quantum Caching",
            changed_by_user_id: "user-1",
            event: "submitted",
            change_description: "Submitted new thesis.",
            occurred_at: "2026-12-14T01:00:00.000Z",
          },
          {
            id: 100,
            thesis_id: 41,
            thesis_title: "   ",
            changed_by_user_id: "missing-user",
            event: "unexpected_event",
            change_description: "",
            occurred_at: "2026-12-13T10:00:00.000Z",
          },
        ],
      },
    ]);
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);
    vi.mocked(loadSupabaseUserNames).mockResolvedValue(
      new Map([["user-1", "Ada Lovelace"]]),
    );

    const result = await getSchoolAdminDashboardSnapshot();

    expect(result.error).toBeNull();
    expect(result.data).toEqual({
      viewer: { profile_name: "Admin User" },
      metrics: {
        total_research: 14,
        pending_docs: 5,
      },
      recent_uploads: [],
      research_by_department: [
        { department: "CS", count: 8 },
        { department: "IT", count: 6 },
      ],
      recent_activity: [
        {
          id: 101,
          thesisId: 42,
          thesisTitle: "Quantum Caching",
          actorName: "Ada Lovelace",
          event: "submitted",
          description: "Submitted new thesis.",
          occurredAt: "2026-12-14T01:00:00.000Z",
        },
        {
          id: 100,
          thesisId: 41,
          thesisTitle: "Untitled thesis",
          actorName: "Unknown user",
          event: "status_changed",
          description: "Thesis activity recorded.",
          occurredAt: "2026-12-13T10:00:00.000Z",
        },
      ],
    });
    expect(loadSupabaseUserNames).toHaveBeenCalledWith(["user-1", "missing-user"]);
    expect(capturedQueries[0]).not.toContain("WHERE t.review_status <> 'trashed'");
  });

  it("excludes trashed thesis audits from recent_activity when viewer is a moderator", async () => {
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
        total_research: "3",
        pending_docs: "1",
        research_by_department: [],
        recent_activity: [],
      },
    ]);
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);

    const result = await getSchoolAdminDashboardSnapshot();

    expect(result.error).toBeNull();
    expect(result.data?.viewer.profile_name).toBe("Moderator User");
    expect(capturedQueries[0]).toContain("WHERE t.review_status <> 'trashed'");
  });

  it("normalizes unexpected database errors into INTERNAL_ERROR", async () => {
    const failingSql = vi.fn().mockRejectedValue(new Error("connection refused"));
    vi.mocked(getSchoolWritePool).mockReturnValue(failingSql as never);

    const result = await getSchoolAdminDashboardSnapshot();

    expect(result).toEqual({
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "The admin dashboard could not be loaded.",
      },
    });
  });
});
