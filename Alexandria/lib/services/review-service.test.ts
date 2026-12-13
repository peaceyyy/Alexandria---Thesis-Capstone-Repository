import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireRole } from "./_guards";
import { makeError } from "./result";
import { createAdminClient } from "../supabase/admin";
import { createClient } from "../supabase/server";
import {
  adminReplaceSubmissionPdf,
  adminUpdateSubmissionMetadata,
  deleteReviewComment,
  finalizeReviewAcceptance,
} from "./review-service";
import {
  removeThesisFileFromStorage,
  uploadAdminThesisPdfToStorage,
} from "../upload/storage-helper";
import type { CurrentUser } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("./_guards", () => ({
  requireOwnership: vi.fn(),
  requireRole: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("../supabase/server", () => ({
  createClient: vi.fn(),
}));
vi.mock("../supabase/admin", () => ({
  createAdminClient: vi.fn(),
}));
vi.mock("../upload/storage-helper", () => ({
  removeThesisFileFromStorage: vi.fn(),
  removeTeaserThumbnailFromStaging: vi.fn(),
  promoteTeaserThumbnailToPublic: vi.fn(),
  removePublicTeaserThumbnail: vi.fn(),
  uploadAdminThesisPdfToStorage: vi.fn(),
  uploadTeaserThumbnailToStaging: vi.fn(),
  uploadAdminTeaserThumbnailToStaging: vi.fn(),
  uploadThesisFileToStorage: vi.fn(),
}));

function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    email: "mod@usc.edu.ph",
    role: "moderator",
    profile_name: "Mod Reviewer",
    usc_id: null,
    affiliation: "professor",
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeReviewThesisRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: "Alexandria Review Submission",
    abstract: "Abstract text.",
    year: 2026,
    department: "Computer Science",
    research_area: "systems",
    study_type: "thesis",
    review_status: "for_review",
    project_progress: "in_progress",
    proposal_approved_on: "2026-01-15",
    publication_date: null,
    publication_link: null,
    deployment_link: null,
    conference: null,
    recommendations: null,
    lessons_learned: null,
    submitted_by_user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    created_at: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeQueryChain(result: unknown) {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  for (const method of ["select", "eq", "order", "limit"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn(async () => result);
  chain.single = vi.fn(async () => result);
  return chain;
}

function makeReviewSubmissionSupabaseMock({
  thesis = makeReviewThesisRow(),
  comments = [],
}: {
  thesis?: Record<string, unknown>;
  comments?: Record<string, unknown>[];
}) {
  return {
    from: vi.fn((table: string) => {
      if (table === "theses") {
        return makeQueryChain({ data: thesis, error: null });
      }
      if (table === "thesis_review_comments") {
        return makeQueryChain({ data: comments, error: null });
      }
      return makeQueryChain({ data: [], error: null });
    }),
    rpc: vi.fn(async () => ({ data: null, error: null })),
  };
}

describe("review-service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows a moderator author to delete their own comment via admin client", async () => {
    const moderator = makeUser({ id: "mod-1", role: "moderator" });
    vi.mocked(requireRole).mockResolvedValue(moderator);

    const deleteEqThesis = vi.fn(async () => ({ error: null }));
    const deleteEqId = vi.fn(() => ({ eq: deleteEqThesis }));
    const adminMock = {
      from: vi.fn((table: string) => {
        if (table === "theses") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: {
                    id: 7,
                    review_status: "for_review",
                    submitted_by_user_id: "member-1",
                  },
                  error: null,
                })),
              })),
            })),
          };
        }
        if (table === "thesis_review_comments") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data: {
                      id: 11,
                      thesis_id: 7,
                      created_by_user_id: "mod-1",
                    },
                    error: null,
                  })),
                })),
              })),
            })),
            delete: vi.fn(() => ({ eq: deleteEqId })),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(createAdminClient).mockReturnValue(adminMock as never);

    const result = await deleteReviewComment({ thesisId: 7, commentId: 11 });

    expect(result).toEqual({ data: { id: 11, thesisId: 7 }, error: null });
    expect(deleteEqId).toHaveBeenCalledWith("id", 11);
    expect(deleteEqThesis).toHaveBeenCalledWith("thesis_id", 7);
  });

  it("blocks a moderator from deleting another reviewer's comment", async () => {
    const moderator = makeUser({ id: "mod-1", role: "moderator" });
    vi.mocked(requireRole).mockResolvedValue(moderator);

    const adminMock = {
      from: vi.fn((table: string) => {
        if (table === "theses") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: {
                    id: 7,
                    review_status: "for_review",
                    submitted_by_user_id: "member-1",
                  },
                  error: null,
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: {
                    id: 11,
                    thesis_id: 7,
                    created_by_user_id: "other-reviewer",
                  },
                  error: null,
                })),
              })),
            })),
          })),
        };
      }),
    };
    vi.mocked(createAdminClient).mockReturnValue(adminMock as never);

    const result = await deleteReviewComment({ thesisId: 7, commentId: 11 });
    expect(result.error?.code).toBe("FORBIDDEN");
  });

  it("rejects deleting a comment when the thesis is accepted or comment is missing", async () => {
    const admin = makeUser({ id: "admin-1", role: "admin" });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const acceptedMock = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: {
                id: 7,
                review_status: "accepted",
                submitted_by_user_id: "member-1",
              },
              error: null,
            })),
          })),
        })),
      })),
    };
    vi.mocked(createAdminClient).mockReturnValue(acceptedMock as never);

    const acceptedResult = await deleteReviewComment({ thesisId: 7, commentId: 11 });
    expect(acceptedResult.error?.code).toBe("VALIDATION_FAILED");

    const missingMock = {
      from: vi.fn((table: string) => {
        if (table === "theses") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: {
                    id: 7,
                    review_status: "for_review",
                    submitted_by_user_id: "member-1",
                  },
                  error: null,
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({ data: null, error: null })),
              })),
            })),
          })),
        };
      }),
    };
    vi.mocked(createAdminClient).mockReturnValue(missingMock as never);

    const missingResult = await deleteReviewComment({ thesisId: 7, commentId: 999 });
    expect(missingResult.error?.code).toBe("NOT_FOUND");
  });

  it("blocks finalizeReviewAcceptance when unresolved revision comments exist", async () => {
    const admin = makeUser({ id: "admin-1", role: "admin" });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const supabaseMock = makeReviewSubmissionSupabaseMock({
      comments: [
        {
          id: 11,
          thesis_id: 7,
          field_key: "study_type",
          comment: "Check study type.",
          created_by_user_id: "mod-1",
          addressed_at: null,
          addressed_by_user_id: null,
          member_revised_at: null,
          created_at: "2026-12-08T10:00:00.000Z",
        },
      ],
    });
    vi.mocked(createClient).mockResolvedValue(supabaseMock as never);
    vi.mocked(createAdminClient).mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn(async () => ({
            data: [{ id: "mod-1", name: "Mod Reviewer" }],
            error: null,
          })),
        })),
      })),
    } as never);

    const result = await finalizeReviewAcceptance(7);

    expect(result).toEqual({
      data: null,
      error: {
        code: "VALIDATION_FAILED",
        message: "Resolve or remove all revision comments before approving this submission.",
      },
    });
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it("preserves a resolved comment on directly edited fields and resolves existing comments on those fields in adminUpdateSubmissionMetadata", async () => {
    const admin = makeUser({ id: "admin-1", role: "admin" });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const supabaseMock = makeReviewSubmissionSupabaseMock({
      thesis: makeReviewThesisRow({ study_type: "thesis" }),
      comments: [],
    });
    vi.mocked(createClient).mockResolvedValue(supabaseMock as never);

    const commentUpdateEqNull = vi.fn(async () => ({ error: null }));
    const commentUpdateIn = vi.fn(() => ({ is: commentUpdateEqNull }));
    const commentUpdateEqThesis = vi.fn(() => ({ in: commentUpdateIn }));
    const commentUpdate = vi.fn(() => ({ eq: commentUpdateEqThesis }));
    const commentInsert = vi.fn(async () => ({ error: null }));

    const adminMock = {
      from: vi.fn((table: string) => {
        if (table === "thesis_review_comments") {
          return {
            update: commentUpdate,
            insert: commentInsert,
          };
        }
        if (table === "users") {
          return {
            select: vi.fn(() => ({
              in: vi.fn(async () => ({ data: [], error: null })),
            })),
          };
        }
        return makeQueryChain({ data: [], error: null });
      }),
    };
    vi.mocked(createAdminClient).mockReturnValue(adminMock as never);

    const result = await adminUpdateSubmissionMetadata({
      thesisId: 7,
      values: {
        title: "Alexandria Review Submission",
        study_type: "capstone",
      },
      correctionReason: "Mistyped",
    });

    expect(result.error).toBeNull();
    expect(commentUpdateIn).toHaveBeenCalledWith("field_key", ["study_type"]);
    expect(commentInsert).toHaveBeenCalledWith([
      expect.objectContaining({
        thesis_id: 7,
        field_key: "study_type",
        comment: "Admin metadata correction: Mistyped",
        created_by_user_id: "admin-1",
        addressed_by_user_id: "admin-1",
      }),
    ]);
  });

  it("blocks moderators from replacing a Supabase submission PDF", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      makeError("FORBIDDEN", "Administrator access is required."),
    );

    const pdfFile = new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "replacement.pdf", {
      type: "application/pdf",
    });
    const result = await adminReplaceSubmissionPdf({
      thesisId: 7,
      file: pdfFile,
    });

    expect(requireRole).toHaveBeenCalledWith(["admin"]);
    expect(result).toEqual({
      data: null,
      error: { code: "FORBIDDEN", message: "Administrator access is required." },
    });
    expect(uploadAdminThesisPdfToStorage).not.toHaveBeenCalled();
  });

  it("allows admins to replace a Supabase submission PDF, resolve pdf_general comments, audit, and remove the old file", async () => {
    const admin = makeUser({ id: "admin-1", role: "admin" });
    vi.mocked(requireRole).mockResolvedValue(admin);
    vi.mocked(uploadAdminThesisPdfToStorage).mockResolvedValue({
      filePath: "admin/admin-1/new-folder/replacement.pdf",
    });
    vi.mocked(removeThesisFileFromStorage).mockResolvedValue(null);

    const supabaseMock = makeReviewSubmissionSupabaseMock({
      thesis: makeReviewThesisRow(),
      comments: [],
    });
    vi.mocked(createClient).mockResolvedValue(supabaseMock as never);

    const fileDemoteEq = vi.fn(async () => ({ error: null }));
    const fileUpdate = vi.fn(() => ({ eq: fileDemoteEq }));
    const fileInsert = vi.fn(async () => ({ error: null }));
    const commentIsNull = vi.fn(async () => ({ error: null }));
    const commentEqField = vi.fn(() => ({ is: commentIsNull }));
    const commentEqThesis = vi.fn(() => ({ eq: commentEqField }));
    const commentUpdate = vi.fn(() => ({ eq: commentEqThesis }));
    const commentInsert = vi.fn(async () => ({ error: null }));
    const auditInsert = vi.fn(async () => ({ error: null }));

    const adminMock = {
      from: vi.fn((table: string) => {
        if (table === "theses") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: { id: 7, review_status: "for_review" },
                  error: null,
                })),
              })),
            })),
            update: vi.fn(() => ({
              eq: vi.fn(async () => ({ error: null })),
            })),
          };
        }
        if (table === "thesis_files") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  eq: vi.fn(() => ({
                    maybeSingle: vi.fn(async () => ({
                      data: { id: 4, storage_path: "uploads/member-1/old/paper.pdf" },
                      error: null,
                    })),
                  })),
                })),
              })),
            })),
            update: fileUpdate,
            insert: fileInsert,
          };
        }
        if (table === "thesis_review_comments") {
          return {
            update: commentUpdate,
            insert: commentInsert,
          };
        }
        if (table === "thesis_audits") {
          return {
            insert: auditInsert,
          };
        }
        if (table === "users") {
          return {
            select: vi.fn(() => ({
              in: vi.fn(async () => ({ data: [], error: null })),
            })),
          };
        }
        return makeQueryChain({ data: [], error: null });
      }),
    };
    vi.mocked(createAdminClient).mockReturnValue(adminMock as never);

    const pdfFile = new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "replacement.pdf", {
      type: "application/pdf",
    });
    const result = await adminReplaceSubmissionPdf({
      thesisId: 7,
      file: pdfFile,
      correctionReason: "Wrong scan uploaded",
    });

    expect(result.error).toBeNull();
    expect(uploadAdminThesisPdfToStorage).toHaveBeenCalledWith(pdfFile, "admin-1");
    expect(fileDemoteEq).toHaveBeenCalledWith("id", 4);
    expect(fileInsert).toHaveBeenCalledWith({
      thesis_id: 7,
      storage_path: "admin/admin-1/new-folder/replacement.pdf",
      file_type: "application/pdf",
      is_primary: true,
    });
    expect(commentEqField).toHaveBeenCalledWith("field_key", "pdf_general");
    expect(commentInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        thesis_id: 7,
        field_key: "pdf_general",
        comment: "Admin PDF replacement: Wrong scan uploaded",
      }),
    );
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        thesis_id: 7,
        changed_by_user_id: "admin-1",
        event: "pdf_replaced",
      }),
    );
    expect(removeThesisFileFromStorage).toHaveBeenCalledWith(
      "uploads/member-1/old/paper.pdf",
    );
  });
});
