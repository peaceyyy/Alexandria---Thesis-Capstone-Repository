import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireRole, requireSession } from "./_guards";
import { makeError } from "./result";
import {
  addSchoolReviewComment,
  adminReplaceSchoolSubmissionPdf,
  adminUpdateSchoolSubmissionMetadata,
  deleteSchoolReviewComment,
  finalizeSchoolReviewAcceptance,
  getOwnSchoolSubmissionForCorrection,
  listSchoolReviewSubmissions,
  resubmitFlaggedSchoolSubmission,
  saveFlaggedSchoolSubmissionCorrection,
  setSchoolReviewStatus,
} from "./school-review-service";
import { getSchoolWritePool, isSchoolThesisUploadEnabled } from "./school-thesis-upload-config";
import type { CurrentUser } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("./_guards", () => ({
  requireRole: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("./school-thesis-upload-config", () => ({
  isSchoolThesisUploadEnabled: vi.fn(),
  getSchoolWritePool: vi.fn(),
}));
vi.mock("../supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        in: vi.fn().mockResolvedValue({ data: [], error: null }),
      })),
    })),
  })),
}));

const IDENTIFIER_MARKER = Symbol("identifier");
type IdentifierToken = { [IDENTIFIER_MARKER]: string };

function isIdentifierToken(value: unknown): value is IdentifierToken {
  return typeof value === "object" && value !== null && IDENTIFIER_MARKER in value;
}

function isTemplateStringsArray(value: unknown): value is TemplateStringsArray {
  return Array.isArray(value) && "raw" in value;
}

function makeIdentifier(name: string): IdentifierToken {
  return { [IDENTIFIER_MARKER]: name };
}

function reconstructSql(strings: TemplateStringsArray, values: unknown[]): string {
  let out = strings[0] ?? "";
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    out += isIdentifierToken(value) ? value[IDENTIFIER_MARKER] : "?";
    out += strings[i + 1] ?? "";
  }
  return out;
}

function createSqlMock(
  handler: (queryText: string, values: unknown[]) => Promise<unknown> = async () => [],
) {
  return vi.fn((firstArg: unknown, ...values: unknown[]) => {
    if (typeof firstArg === "string") {
      return makeIdentifier(firstArg);
    }
    if (!isTemplateStringsArray(firstArg)) {
      return firstArg;
    }
    return handler(reconstructSql(firstArg, values), values);
  });
}

function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "user@usc.edu.ph",
    profile_name: "Test User",
    usc_id: 24103175,
    role: "member",
    affiliation: "student",
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeDbThesis(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: "Alexandria QA Campus Room Finder",
    abstract:
      "A synthetic work-in-progress research record validating school-backed review and corrections.",
    year: 2026,
    department: "CS",
    research_area: "web_development",
    review_status: "for_review",
    project_progress: "in_progress",
    proposal_approved_on: "2026-01-15",
    publication_date: null,
    publication_link: null,
    deployment_link: null,
    conference: null,
    recommendations: "Evaluate indoor floor transitions in the next phase.",
    lessons_learned: "Keep indoor room geometry separate from static UI routes.",
    submitted_by_user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    created_at: "2026-12-06T01:41:06.000Z",
    study_type: "thesis",
    ...overrides,
  };
}

describe("school-review-service", () => {
  let tempRoot: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempRoot = await mkdtemp(path.join(os.tmpdir(), "alexandria-school-review-"));
    vi.stubEnv("DCISM_THESIS_PDF_DIR", tempRoot);
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(true);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(tempRoot, { recursive: true, force: true });
  });

  it("denies moderators from listing trashed submissions", async () => {
    vi.mocked(requireRole).mockResolvedValue(
      makeUser({ id: "mod-1", role: "moderator" }),
    );

    const result = await listSchoolReviewSubmissions({ reviewStatus: "trashed" });

    expect(result).toEqual({
      data: null,
      error: { code: "FORBIDDEN", message: "Only administrators can view trashed submissions." },
    });
  });

  it("blocks moderators from commenting on their own submissions", async () => {
    const moderatorId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    vi.mocked(requireRole).mockResolvedValue(
      makeUser({ id: moderatorId, role: "moderator" }),
    );

    const sqlMock = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const txFn = createSqlMock(async () => [
          { id: 7, review_status: "for_review", submitted_by_user_id: moderatorId },
        ]);
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await addSchoolReviewComment({
      thesisId: 7,
      fieldKey: "title",
      comment: "Self review comment",
    });

    expect(result).toEqual({
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Moderators cannot review or comment on their own submissions.",
      },
    });
  });

  it("allows moderators to comment on another user's submission and writes an audit event", async () => {
    const moderator = makeUser({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      role: "moderator",
      profile_name: "Mod Reviewer",
    });
    vi.mocked(requireRole).mockResolvedValue(moderator);

    const txCalls: unknown[] = [];
    const sqlMock = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const txFn = createSqlMock(async (queryText, values) => {
          txCalls.push([queryText, ...values]);
          if (txCalls.length === 1) {
            return [{
              id: 7,
              review_status: "for_review",
              submitted_by_user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            }];
          }
          if (txCalls.length === 2) {
            return [{
              id: 11,
              thesis_id: 7,
              field_key: "abstract",
              comment: "Clarify scope.",
              created_by_user_id: moderator.id,
              addressed_at: null,
              addressed_by_user_id: null,
              member_revised_at: null,
              created_at: "2026-12-06T02:00:00.000Z",
            }];
          }
          return [];
        });
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await addSchoolReviewComment({
      thesisId: 7,
      fieldKey: "abstract",
      comment: "Clarify scope.",
    });

    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({
      id: 11,
      fieldKey: "abstract",
      comment: "Clarify scope.",
      createdByName: "Mod Reviewer",
    });
    expect(txCalls).toHaveLength(3);
  });

  it("blocks moderators from changing review status or direct-editing metadata", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      makeError("FORBIDDEN", "You do not have the required role to perform this action."),
    );

    const statusResult = await setSchoolReviewStatus({ thesisId: 7, nextStatus: "accepted" });
    expect(statusResult.error?.code).toBe("FORBIDDEN");

    const editResult = await adminUpdateSchoolSubmissionMetadata({
      thesisId: 7,
      values: { title: "Updated Title Here" },
      correctionReason: "Fix typo",
    });
    expect(editResult.error?.code).toBe("FORBIDDEN");
  });

  it("prevents admins from flagging a submission that has no unrevised comments", async () => {
    vi.mocked(requireRole).mockResolvedValue(
      makeUser({ id: "admin-1", role: "admin" }),
    );

    const sqlMock = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        let step = 0;
        const txFn = createSqlMock(async () => {
          step += 1;
          if (step === 1) return [makeDbThesis({ review_status: "for_review" })];
          return [];
        });
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await setSchoolReviewStatus({ thesisId: 7, nextStatus: "flagged" });

    expect(result).toEqual({
      data: null,
      error: {
        code: "VALIDATION_FAILED",
        message: "Add at least one review comment before flagging this submission for revision.",
      },
    });
  });

  it("prevents admins from accepting completed work missing a PDF or publication fields", async () => {
    vi.mocked(requireRole).mockResolvedValue(
      makeUser({ id: "admin-1", role: "admin" }),
    );

    const sqlMock = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        let step = 0;
        const txFn = createSqlMock(async () => {
          step += 1;
          if (step === 1) {
            return [makeDbThesis({ review_status: "for_review", project_progress: "completed" })];
          }
          return [];
        });
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await setSchoolReviewStatus({ thesisId: 7, nextStatus: "accepted" });

    expect(result).toEqual({
      data: null,
      error: {
        code: "VALIDATION_FAILED",
        message: "A final PDF is required for completed work.",
      },
    });
  });

  it("allows an admin to self-approve a valid submission and records self_approved audit details", async () => {
    const adminId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    vi.mocked(requireRole).mockResolvedValue(
      makeUser({ id: adminId, role: "admin" }),
    );

    const auditPayloads: unknown[][] = [];
    const sqlMock = Object.assign(
      createSqlMock(async () => [
        makeDbThesis({ review_status: "accepted", submitted_by_user_id: adminId }),
      ]),
      {
        begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          let step = 0;
          const txFn = createSqlMock(async (_queryText, values) => {
            step += 1;
            if (step === 1) return [makeDbThesis({ review_status: "for_review", submitted_by_user_id: adminId })];
            if (step === 4) auditPayloads.push(values);
            return [];
          });
          return callback(txFn);
        }),
      },
    );
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await setSchoolReviewStatus({ thesisId: 7, nextStatus: "accepted" });

    expect(result.error).toBeNull();
    expect(result.data?.reviewStatus).toBe("accepted");
    const auditDetails = JSON.parse(String(auditPayloads[0]![4]));
    expect(auditDetails).toEqual({
      from: "for_review",
      to: "accepted",
      self_approved: true,
    });
  });

  it("allows a moderator owner to load, save corrections, replace PDF, and resubmit their own flagged work", async () => {
    const moderatorOwner = makeUser({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      role: "moderator",
    });
    vi.mocked(requireSession).mockResolvedValue(moderatorOwner);

    const oldKey = "11111111-1111-4111-8111-111111111111.pdf";
    await writeFile(path.join(tempRoot, oldKey), "%PDF-1.4\nold\n");

    const bundleSqlMock = Object.assign(
      createSqlMock(async () => [
        makeDbThesis({
          review_status: "flagged",
          submitted_by_user_id: moderatorOwner.id,
        }),
      ]),
      {
        begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          let step = 0;
          const txFn = createSqlMock(async () => {
            step += 1;
            if (step === 1) {
              return [
                makeDbThesis({
                  review_status: "flagged",
                  submitted_by_user_id: moderatorOwner.id,
                }),
              ];
            }
            if (step === 2) {
              return [{ id: 3, storage_key: oldKey }];
            }
            return [];
          });
          return callback(txFn);
        }),
      },
    );
    vi.mocked(getSchoolWritePool).mockReturnValue(bundleSqlMock as never);

    const ownResult = await getOwnSchoolSubmissionForCorrection(7);
    expect(ownResult.error).toBeNull();
    expect(ownResult.data?.submittedByUserId).toBe(moderatorOwner.id);

    const replacementPdf = new File(["%PDF-1.4\nnew-content\n"], "fixed.pdf", {
      type: "application/pdf",
    });
    const saveResult = await saveFlaggedSchoolSubmissionCorrection({
      thesisId: 7,
      values: { title: "Alexandria QA Campus Room Finder Revised" },
      file: replacementPdf,
    });

    expect(saveResult.error).toBeNull();
    const diskFiles = await readdir(tempRoot);
    expect(diskFiles).toHaveLength(1);
    expect(diskFiles[0]).not.toBe(oldKey);
    expect(diskFiles[0]).toMatch(/^[0-9a-f-]{36}\.pdf$/);

    const resubmitResult = await resubmitFlaggedSchoolSubmission(7);
    expect(resubmitResult.error).toBeNull();
  });

  it("removes only the new replacement PDF if saving flagged corrections fails on rollback", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const owner = makeUser({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", role: "member" });
    vi.mocked(requireSession).mockResolvedValue(owner);

    const oldKey = "11111111-1111-4111-8111-111111111111.pdf";
    await writeFile(path.join(tempRoot, oldKey), "%PDF-1.4\nold\n");

    const sqlMock = Object.assign(createSqlMock(), {
      begin: vi.fn(async () => {
        throw makeError("FORBIDDEN", "Only flagged submissions can be edited by owners.");
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await saveFlaggedSchoolSubmissionCorrection({
      thesisId: 7,
      values: { title: "Updated Title" },
      file: new File(["%PDF-1.4\nnew\n"], "new.pdf", { type: "application/pdf" }),
    });

    expect(result.error?.code).toBe("FORBIDDEN");
    expect(await readdir(tempRoot)).toEqual([oldKey]);
    consoleSpy.mockRestore();
  });

  it("allows a moderator author or an admin to delete a review comment while under review", async () => {
    const moderator = makeUser({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      role: "moderator",
    });
    vi.mocked(requireRole).mockResolvedValue(moderator);

    const txCalls: unknown[] = [];
    const sqlMock = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        let step = 0;
        const txFn = createSqlMock(async (queryText, values) => {
          txCalls.push([queryText, ...values]);
          step += 1;
          if (step === 1) return [makeDbThesis({ review_status: "for_review" })];
          if (step === 2) {
            return [{ id: 11, thesis_id: 7, created_by_user_id: moderator.id }];
          }
          if (step === 3) return [{ id: 11 }];
          return [];
        });
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await deleteSchoolReviewComment({ thesisId: 7, commentId: 11 });

    expect(result).toEqual({
      data: { id: 11, thesisId: 7 },
      error: null,
    });
    expect(txCalls).toHaveLength(3);
  });

  it("blocks a moderator from deleting another reviewer's comment or comments on their own submission", async () => {
    const moderator = makeUser({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      role: "moderator",
    });
    vi.mocked(requireRole).mockResolvedValue(moderator);

    const otherAuthorPool = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        let step = 0;
        const txFn = createSqlMock(async () => {
          step += 1;
          if (step === 1) return [makeDbThesis({ review_status: "for_review" })];
          if (step === 2) {
            return [{ id: 11, thesis_id: 7, created_by_user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }];
          }
          return [];
        });
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(otherAuthorPool as never);

    const otherAuthorResult = await deleteSchoolReviewComment({ thesisId: 7, commentId: 11 });
    expect(otherAuthorResult.error?.code).toBe("FORBIDDEN");

    const ownThesisPool = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const txFn = createSqlMock(async () => [
          makeDbThesis({ review_status: "for_review", submitted_by_user_id: moderator.id }),
        ]);
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(ownThesisPool as never);

    const ownThesisResult = await deleteSchoolReviewComment({ thesisId: 7, commentId: 11 });
    expect(ownThesisResult.error?.code).toBe("FORBIDDEN");
  });

  it("rejects deleting a comment when the thesis is already accepted or the comment is missing", async () => {
    const admin = makeUser({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      role: "admin",
    });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const acceptedPool = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const txFn = createSqlMock(async () => [makeDbThesis({ review_status: "accepted" })]);
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(acceptedPool as never);

    const acceptedResult = await deleteSchoolReviewComment({ thesisId: 7, commentId: 11 });
    expect(acceptedResult.error?.code).toBe("VALIDATION_FAILED");

    const missingPool = Object.assign(createSqlMock(), {
      begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        let step = 0;
        const txFn = createSqlMock(async () => {
          step += 1;
          if (step === 1) return [makeDbThesis({ review_status: "for_review" })];
          return [];
        });
        return callback(txFn);
      }),
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(missingPool as never);

    const missingResult = await deleteSchoolReviewComment({ thesisId: 7, commentId: 999 });
    expect(missingResult.error?.code).toBe("NOT_FOUND");
  });

  it("blocks finalizeSchoolReviewAcceptance when unresolved revision comments exist", async () => {
    const admin = makeUser({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      role: "admin",
    });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const sqlMock = Object.assign(
      createSqlMock(async () => [{ id: 11 }]),
      {
        begin: vi.fn(),
      },
    );
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await finalizeSchoolReviewAcceptance(7);

    expect(result).toEqual({
      data: null,
      error: {
        code: "VALIDATION_FAILED",
        message: "Resolve or remove all revision comments before approving this submission.",
      },
    });
    expect(sqlMock.begin).not.toHaveBeenCalled();
  });

  it("preserves a resolved comment on directly edited fields and resolves existing comments on those fields", async () => {
    const admin = makeUser({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      role: "admin",
    });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const txQueries: Array<{ query: string; values: unknown[] }> = [];
    const sqlMock = Object.assign(
      createSqlMock(async (sqlText) => {
        if (sqlText.includes("FROM alexandria_scratch.theses")) {
          return [makeDbThesis({ study_type: "capstone" })];
        }
        if (sqlText.includes("FROM alexandria_scratch.thesis_review_comments")) {
          return [
            {
              id: 21,
              thesis_id: 7,
              field_key: "study_type",
              comment: "Admin metadata correction: Mistyped",
              created_by_user_id: admin.id,
              addressed_at: "2026-12-08T11:30:00.000Z",
              addressed_by_user_id: admin.id,
              member_revised_at: "2026-12-08T11:30:00.000Z",
              created_at: "2026-12-08T11:30:00.000Z",
            },
          ];
        }
        return [];
      }),
      {
        begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          let step = 0;
          const txFn = createSqlMock(async (queryText, values) => {
            txQueries.push({ query: queryText, values });
            step += 1;
            if (step === 1) {
              return [makeDbThesis({ review_status: "for_review", study_type: "thesis" })];
            }
            return [];
          });
          return callback(txFn);
        }),
      },
    );
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await adminUpdateSchoolSubmissionMetadata({
      thesisId: 7,
      values: {
        title: "Alexandria QA Campus Room Finder",
        study_type: "capstone",
      },
      correctionReason: "Mistyped",
    });

    expect(result.error).toBeNull();
    const resolveUpdate = txQueries.find((entry) =>
      entry.query.includes("UPDATE alexandria_scratch.thesis_review_comments"),
    );
    expect(resolveUpdate).toBeDefined();

    const commentInsert = txQueries.find((entry) =>
      entry.query.includes("INSERT INTO alexandria_scratch.thesis_review_comments"),
    );
    expect(commentInsert).toBeDefined();
    expect(commentInsert?.values).toContain("study_type");
    expect(commentInsert?.values).toContain("Admin metadata correction: Mistyped");
    expect(commentInsert?.values).not.toContain("title");
  });

  it("blocks moderators from replacing a school submission PDF", async () => {
    vi.mocked(requireRole).mockRejectedValue(
      makeError("FORBIDDEN", "Administrator access is required."),
    );

    const pdfFile = new File(["%PDF-1.4 content"], "replacement.pdf", {
      type: "application/pdf",
    });
    const result = await adminReplaceSchoolSubmissionPdf({
      thesisId: 7,
      file: pdfFile,
    });

    expect(requireRole).toHaveBeenCalledWith(["admin"]);
    expect(result).toEqual({
      data: null,
      error: { code: "FORBIDDEN", message: "Administrator access is required." },
    });
    expect(await readdir(tempRoot)).toEqual([]);
  });

  it("allows admins to replace a primary PDF, resolve pdf_general comments, remove the old file, and audit", async () => {
    const admin = makeUser({ id: "admin-1", role: "admin" });
    vi.mocked(requireRole).mockResolvedValue(admin);

    const oldStorageKey = "99999999-9999-4999-8999-999999999999.pdf";
    await writeFile(path.join(tempRoot, oldStorageKey), "%PDF-1.4 old");

    const txQueries: Array<{ query: string; values: unknown[] }> = [];
    const sqlMock = Object.assign(
      createSqlMock(async (sqlText) => {
        if (sqlText.includes("FROM alexandria_scratch.theses")) {
          return [makeDbThesis()];
        }
        if (sqlText.includes("FROM alexandria_scratch.thesis_files")) {
          return [{ storage_key: "new-key.pdf", byte_size: 20 }];
        }
        return [];
      }),
      {
        begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          let step = 0;
          const txFn = createSqlMock(async (queryText, values) => {
            txQueries.push({ query: queryText, values });
            step += 1;
            if (step === 1) {
              return [{ id: 7, review_status: "for_review" }];
            }
            if (step === 2) {
              return [{ id: 4, storage_key: oldStorageKey }];
            }
            return [];
          });
          return callback(txFn);
        }),
      },
    );
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const pdfFile = new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "replacement.pdf", {
      type: "application/pdf",
    });
    const result = await adminReplaceSchoolSubmissionPdf({
      thesisId: 7,
      file: pdfFile,
      correctionReason: "Uploaded corrupt scan",
    });

    expect(result.error).toBeNull();
    const filesOnDisk = await readdir(tempRoot);
    expect(filesOnDisk).not.toContain(oldStorageKey);
    expect(filesOnDisk.some((name) => name.endsWith(".pdf"))).toBe(true);

    const resolveUpdate = txQueries.find((entry) =>
      entry.query.includes("UPDATE alexandria_scratch.thesis_review_comments"),
    );
    expect(resolveUpdate).toBeDefined();

    const commentInsert = txQueries.find((entry) =>
      entry.query.includes("INSERT INTO alexandria_scratch.thesis_review_comments"),
    );
    expect(commentInsert?.values).toContain(
      "Admin PDF replacement: Uploaded corrupt scan",
    );

    const auditInsert = txQueries.find((entry) =>
      entry.query.includes("INSERT INTO alexandria_scratch.thesis_audits"),
    );
    expect(auditInsert?.query).toContain("'pdf_replaced'");
    expect(auditInsert?.values).toContain(
      "Administrator replaced the primary PDF: Uploaded corrupt scan",
    );
  });
});
