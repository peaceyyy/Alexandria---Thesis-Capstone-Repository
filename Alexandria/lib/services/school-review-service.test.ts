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
  setSchoolPublicRelease,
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
    if (!/^\s*(SELECT|WITH|INSERT|UPDATE|DELETE)\b/i.test(firstArg[0])) {
      return makeIdentifier(reconstructSql(firstArg, values));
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
    completed_on: null,
    conference_presented_on: null,
    public_released_at: null,
    public_released_by: null,
    release_version: "2026-12-06 01:41:06+00",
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
    vi.stubEnv("APP_ENV", "staging");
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

  it("prevents admins from accepting completed work missing a PDF or final defense date", async () => {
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

  it("rejects a stale release confirmation before changing access", async () => {
    vi.mocked(requireRole).mockResolvedValue(makeUser({ role: "moderator" }));
    const tx = createSqlMock(async () => [makeDbThesis({ review_status: "accepted", project_progress: "completed" })]);
    const sqlMock = Object.assign(createSqlMock(), { begin: vi.fn(async (callback) => callback(tx)) });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);
    const result = await setSchoolPublicRelease({ thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: "stale" });
    expect(result.error?.code).toBe("VALIDATION_FAILED");
    expect(result.error?.message).toContain("submission has changed");
  });

  it("releases a completed capstone once and withdraws it with separate audit events", async () => {
    const moderator = makeUser({ role: "moderator" });
    vi.mocked(requireRole).mockResolvedValue(moderator);
    const storageKey = "11111111-2222-4333-8444-555555555555.pdf";
    const pdf = "%PDF-1.4\nfinal study\n";
    await writeFile(path.join(tempRoot, storageKey), pdf);
    const primary = { id: 11, storage_key: storageKey, byte_size: Buffer.byteLength(pdf) };
    let version = 1;
    let thesis = makeDbThesis({
      review_status: "accepted",
      project_progress: "completed",
      study_type: "capstone",
      completed_on: "2026-02-01",
      release_version: `2026-12-06 01:41:0${version}+00`,
    });
    const events: string[] = [];
    const read = async (query: string) => {
      if (query.includes("FROM alexandria_scratch.theses")) return [thesis];
      if (query.includes("FROM alexandria_scratch.thesis_files")) return [primary];
      return [];
    };
    const tx = createSqlMock(async (query) => {
      if (query.includes("UPDATE alexandria_scratch.theses")) {
        const withdrawing = query.includes("public_released_at = NULL");
        version += 1;
        thesis = makeDbThesis({
          ...thesis,
          public_released_at: withdrawing ? null : "2026-12-07T00:00:00Z",
          public_released_by: withdrawing ? null : moderator.id,
          release_version: `2026-12-06 01:41:0${version}+00`,
        });
        return [];
      }
      if (query.includes("INSERT INTO alexandria_scratch.thesis_audits")) {
        events.push(query.includes("'public_released'") ? "public_released" : "public_withdrawn");
        return [];
      }
      return read(query);
    });
    const sqlMock = Object.assign(createSqlMock(read), { begin: vi.fn(async (callback) => callback(tx)) });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);
    const release = { thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: thesis.release_version };
    expect((await setSchoolPublicRelease(release)).data?.publicReleased).toBe(true);
    // Retrying with the original expectedVersion must still succeed idempotently even after updated_at rotated.
    expect((await setSchoolPublicRelease(release)).data?.publicReleased).toBe(true);
    expect((await setSchoolPublicRelease({ thesisId: 7, makePublic: false })).data?.publicReleased).toBe(false);
    expect(events).toEqual(["public_released", "public_withdrawn"]);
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

  describe("admin metadata edits and public release", () => {
    const admin = () => makeUser({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", role: "admin" });

    function setupAdminEdit(thesis: ReturnType<typeof makeDbThesis>) {
      vi.mocked(requireRole).mockResolvedValue(admin());
      const txQueries: Array<{ query: string; values: unknown[] }> = [];
      const sqlMock = Object.assign(
        createSqlMock(async (sqlText) => {
          if (sqlText.includes("FROM alexandria_scratch.theses")) return [thesis];
          return [];
        }),
        {
          begin: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
            const txFn = createSqlMock(async (queryText, values) => {
              txQueries.push({ query: queryText, values });
              if (queryText.includes("FROM alexandria_scratch.theses")) return [thesis];
              if (queryText.includes("FROM alexandria_scratch.thesis_files")) return [{ id: 1 }];
              return [];
            });
            return callback(txFn);
          }),
        },
      );
      vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);
      return txQueries;
    }

    const releasedThesis = (overrides: Record<string, unknown> = {}) => makeDbThesis({
      review_status: "accepted",
      project_progress: "completed",
      study_type: "thesis",
      completed_on: "2026-02-01",
      conference: "Old Conf",
      conference_presented_on: "2026-03-01",
      public_released_at: "2026-03-05T00:00:00Z",
      public_released_by: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      ...overrides,
    });

    it("keeps public release when only optional journal fields or non-gating dates change", async () => {
      const txQueries = setupAdminEdit(releasedThesis());

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: {
          publication_link: "https://example.org/journal-paper",
          completed_on: "",
          conference_presented_on: "",
        },
        correctionReason: "Added journal link and cleared unrecorded dates",
      });

      expect(result.error).toBeNull();
      expect(result.data?.publicationDate).toBeNull();
      const update = txQueries.find((entry) => entry.query.includes("UPDATE alexandria_scratch.theses"));
      expect(update?.query).not.toContain("public_released_at = NULL");
      expect(txQueries.some((entry) => entry.query.includes("'public_withdrawn'"))).toBe(false);
    });

    it("allows admins to clear proposal_approved_on to null and withdraws public release", async () => {
      const txQueries = setupAdminEdit(releasedThesis());

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: { proposal_approved_on: "" },
        correctionReason: "Proposal date was incorrect and not yet confirmed",
      });

      expect(result.error).toBeNull();
      const update = txQueries.find((entry) => entry.query.includes("UPDATE alexandria_scratch.theses"));
      expect(update?.query).toContain("public_released_at = NULL");
      expect(update?.values).not.toContain("2026-01-15");
    });

    it("withdraws public release when release evidence changes and records which fields caused it", async () => {
      const txQueries = setupAdminEdit(releasedThesis());

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: { conference: "New Conf" },
        correctionReason: "Corrected conference name",
      });

      expect(result.error).toBeNull();
      const update = txQueries.find((entry) => entry.query.includes("UPDATE alexandria_scratch.theses"));
      expect(update?.query).toContain("public_released_at = NULL");
      const withdrawal = txQueries.find((entry) => entry.query.includes("'public_withdrawn'"));
      expect(withdrawal).toBeDefined();
      const details = JSON.parse(String(withdrawal!.values.find((value) => typeof value === "string" && value.startsWith("{"))));
      expect(details.editedFields).toContain("conference");
    });

    it("clears completion and conference evidence when progress is moved back to work in progress", async () => {
      const txQueries = setupAdminEdit(releasedThesis({
        public_released_at: null,
        public_released_by: null,
        publication_date: "2026-04-01",
        publication_link: "https://example.org/p",
      }));

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: { project_progress: "in_progress" },
        correctionReason: "Defense was recorded by mistake",
      });

      expect(result.error).toBeNull();
      const update = txQueries.find((entry) => entry.query.includes("UPDATE alexandria_scratch.theses"));
      expect(update?.values).toContain("2026-01-15");
      for (const stale of ["2026-02-01", "2026-03-01", "2026-04-01", "Old Conf", "https://example.org/p"]) {
        expect(update?.values).not.toContain(stale);
      }
    });

    it("clears conference evidence when a thesis is changed to a capstone", async () => {
      const txQueries = setupAdminEdit(releasedThesis({ public_released_at: null, public_released_by: null }));

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: { study_type: "capstone" },
        correctionReason: "Wrong study type",
      });

      expect(result.error).toBeNull();
      const update = txQueries.find((entry) => entry.query.includes("UPDATE alexandria_scratch.theses"));
      expect(update?.values).not.toContain("Old Conf");
      expect(update?.values).not.toContain("2026-03-01");
    });

    it("validates thesis conference evidence, blocks moderator self-release, checks PDF size on disk, and records selfReleased", async () => {
      const storageKey = "22222222-3333-4444-8555-666666666666.pdf";
      const pdf = "%PDF-1.4\nthesis study\n";
      await writeFile(path.join(tempRoot, storageKey), pdf);
      const primary = { id: 12, storage_key: storageKey, byte_size: Buffer.byteLength(pdf) };

      // 1) Moderator self-release is forbidden.
      const moderator = makeUser({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", role: "moderator" });
      vi.mocked(requireRole).mockResolvedValue(moderator);
      let thesis: Record<string, unknown> = releasedThesis({
        submitted_by_user_id: moderator.id,
        public_released_at: null,
        public_released_by: null,
      });
      const read = async (query: string) => {
        if (query.includes("FROM alexandria_scratch.theses")) return [thesis];
        if (query.includes("FROM alexandria_scratch.thesis_files")) return [primary];
        return [];
      };
      const auditDetails: Record<string, unknown>[] = [];
      const tx = createSqlMock(async (query, values) => {
        if (query.includes("INSERT INTO alexandria_scratch.thesis_audits")) {
          const jsonArg = values.find((value): value is string => typeof value === "string" && value.startsWith("{"));
          if (jsonArg) auditDetails.push(JSON.parse(jsonArg));
        }
        if (query.includes("UPDATE alexandria_scratch.theses")) {
          thesis = { ...thesis, public_released_at: "2026-12-07T00:00:00Z", public_released_by: moderator.id };
        }
        return read(query);
      });
      vi.mocked(getSchoolWritePool).mockReturnValue(Object.assign(createSqlMock(read), { begin: vi.fn(async (cb) => cb(tx)) }) as never);

      const selfMod = await setSchoolPublicRelease({ thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: String(thesis.release_version) });
      expect(selfMod.error?.code).toBe("FORBIDDEN");

      // 2) Thesis missing conference name is rejected even when presentation date is omitted.
      vi.mocked(requireRole).mockResolvedValue(admin());
      thesis = releasedThesis({ public_released_at: null, public_released_by: null, conference: null, conference_presented_on: null });
      const missingConference = await setSchoolPublicRelease({ thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: String(thesis.release_version) });
      expect(missingConference.error?.code).toBe("VALIDATION_FAILED");

      // 2b) Thesis with conference name but no defense/presentation dates can be released.
      thesis = releasedThesis({ public_released_at: null, public_released_by: null, completed_on: null, conference_presented_on: null });
      const releasedWithoutDates = await setSchoolPublicRelease({ thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: String(thesis.release_version) });
      expect(releasedWithoutDates.error).toBeNull();

      // 3) PDF byte size mismatch fails before releasing.
      thesis = releasedThesis({ public_released_at: null, public_released_by: null });
      const origSize = primary.byte_size;
      primary.byte_size = origSize + 100;
      const mismatch = await setSchoolPublicRelease({ thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: String(thesis.release_version) });
      expect(mismatch.error?.code).toBe("VALIDATION_FAILED");
      expect(mismatch.error?.message).toContain("verified on the school storage server");

      // 4) Valid thesis release records selfReleased = false when admin differs from submitter.
      primary.byte_size = origSize;
      const released = await setSchoolPublicRelease({ thesisId: 7, makePublic: true, evidenceConfirmed: true, expectedVersion: String(thesis.release_version) });
      expect(released.error).toBeNull();
      expect(released.data?.publicReleased).toBe(true);
      expect(auditDetails.at(-1)).toMatchObject({
        from: "university_only",
        to: "public",
        studyType: "thesis",
        selfReleased: false,
      });
    });

    it("withdraws public release when status changes or primary PDF is replaced", async () => {
      vi.mocked(requireRole).mockResolvedValue(admin());
      const released = releasedThesis();
      const statusQueries: string[] = [];
      const statusTx = createSqlMock(async (query) => {
        statusQueries.push(query);
        if (query.includes("FROM alexandria_scratch.theses")) return [released];
        return [];
      });
      vi.mocked(getSchoolWritePool).mockReturnValue(Object.assign(createSqlMock(async () => [released]), { begin: vi.fn(async (cb) => cb(statusTx)) }) as never);

      const statusResult = await setSchoolReviewStatus({ thesisId: 7, nextStatus: "for_review" });
      expect(statusResult.error).toBeNull();
      expect(statusQueries.some((q) => q.includes("UPDATE alexandria_scratch.theses") && q.includes("public_released_at = NULL"))).toBe(true);
      expect(statusQueries.some((q) => q.includes("'public_withdrawn'"))).toBe(true);

      const oldKey = "77777777-7777-4777-8777-777777777777.pdf";
      await writeFile(path.join(tempRoot, oldKey), "%PDF-1.4 old");
      const pdfQueries: string[] = [];
      const pdfTx = createSqlMock(async (query) => {
        pdfQueries.push(query);
        if (query.includes("FROM alexandria_scratch.theses")) return [released];
        if (query.includes("FROM alexandria_scratch.thesis_files")) return [{ id: 4, storage_key: oldKey }];
        return [];
      });
      vi.mocked(getSchoolWritePool).mockReturnValue(Object.assign(createSqlMock(async () => [released]), { begin: vi.fn(async (cb) => cb(pdfTx)) }) as never);

      const pdfResult = await adminReplaceSchoolSubmissionPdf({
        thesisId: 7,
        file: new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "new.pdf", { type: "application/pdf" }),
        correctionReason: "Updated final scan",
      });
      expect(pdfResult.error).toBeNull();
      expect(pdfQueries.some((q) => q.includes("UPDATE alexandria_scratch.theses") && q.includes("public_released_at = NULL"))).toBe(true);
      expect(pdfQueries.some((q) => q.includes("'public_withdrawn'"))).toBe(true);
    });

    it("includes public-release columns when querying the production schema", async () => {
      vi.stubEnv("APP_ENV", "production");
      vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_prod_db");
      vi.mocked(requireRole).mockResolvedValue(admin());
      const queries: string[] = [];
      const sqlMock = createSqlMock(async (query) => {
        queries.push(query);
        if (query.includes("FROM alexandria_prod_db.theses")) return [makeDbThesis({ review_status: "accepted" })];
        return [];
      });
      vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

      await listSchoolReviewSubmissions({ reviewStatus: "accepted" });
      const selectQuery = queries.find((q) => q.includes("FROM alexandria_prod_db.theses"));
      expect(selectQuery).toContain("public_released_at");
      expect(selectQuery).toContain("public_released_by");
      expect(selectQuery).toContain("'publicReleased'");
    });

    it("omits all four public-release columns on unmigrated schemas", async () => {
      vi.stubEnv("APP_ENV", "production");
      vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_legacy");
      vi.mocked(requireRole).mockResolvedValue(admin());
      const queries: string[] = [];
      const sqlMock = createSqlMock(async (query) => {
        queries.push(query);
        if (query.includes("FROM alexandria_legacy.theses")) return [makeDbThesis({ review_status: "accepted" })];
        return [];
      });
      vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

      await listSchoolReviewSubmissions({ reviewStatus: "accepted" });
      for (const query of queries) {
        expect(query).not.toContain("completed_on");
        expect(query).not.toContain("conference_presented_on");
        expect(query).not.toContain("public_released_at");
        expect(query).not.toContain("public_released_by");
      }
    });

    it("clears a capstone deployment_link when switched to thesis on production school Postgres", async () => {
      vi.stubEnv("APP_ENV", "production");
      vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_prod_db");
      vi.mocked(requireRole).mockResolvedValue(admin());
      const capstone = makeDbThesis({
        review_status: "for_review",
        project_progress: "in_progress",
        study_type: "capstone",
        deployment_link: "https://demo.example.org",
      });
      const txQueries: Array<{ query: string; values: unknown[] }> = [];
      const tx = createSqlMock(async (query, values) => {
        txQueries.push({ query, values });
        if (query.includes("FROM alexandria_prod_db.theses")) return [capstone];
        return [];
      });
      vi.mocked(getSchoolWritePool).mockReturnValue(
        Object.assign(createSqlMock(async () => [capstone]), { begin: vi.fn(async (cb) => cb(tx)) }) as never,
      );

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: { study_type: "thesis" },
        correctionReason: "Was actually a thesis",
      });

      expect(result.error).toBeNull();
      const update = txQueries.find((entry) => entry.query.includes("UPDATE alexandria_prod_db.theses"));
      expect(update?.values).not.toContain("https://demo.example.org");
    });

    it("rejects conference_presented_on earlier than proposal_approved_on during admin metadata edits", async () => {
      setupAdminEdit(releasedThesis({ public_released_at: null, public_released_by: null }));

      const result = await adminUpdateSchoolSubmissionMetadata({
        thesisId: 7,
        values: { conference_presented_on: "2026-01-01" },
        correctionReason: "Typo in presentation date",
      });

      expect(result.error?.code).toBe("VALIDATION_FAILED");
      expect(result.error?.message).toBe("Conference presentation date cannot be earlier than the proposal approval date.");
    });
  });
});
