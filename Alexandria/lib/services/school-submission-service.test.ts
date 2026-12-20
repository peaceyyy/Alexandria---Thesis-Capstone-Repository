import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "./_guards";
import { listOwnSchoolSubmissions, submitSchoolThesis } from "./school-submission-service";
import { getSchoolWritePool, isSchoolThesisUploadEnabled } from "./school-thesis-upload-config";
import type { CurrentUser } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("./_guards", () => ({
  requireSession: vi.fn(),
}));
vi.mock("./school-thesis-upload-config", () => ({
  isSchoolThesisUploadEnabled: vi.fn(),
  getSchoolWritePool: vi.fn(),
}));

const VALID_REQUEST_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeMember(): CurrentUser {
  return {
    id: "12345678-1234-4123-8123-1234567890ab",
    email: "member@usc.edu.ph",
    profile_name: "QA Member",
    usc_id: 24103175,
    role: "member",
    affiliation: "student",
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function makePayload(overrides: Record<string, unknown> = {}) {
  return {
    title: "Alexandria QA Campus Room Finder",
    abstract:
      "A synthetic work-in-progress research record validating school-backed submissions and private PDF delivery.",
    department: "CS",
    research_area: "web_development",
    authors: [
      {
        user_id: null,
        display_name: "Alexandria QA Author",
        contribution_role: "author",
        sort_order: 1,
      },
      {
        user_id: null,
        display_name: "Alexandria QA Adviser",
        contribution_role: "adviser",
        sort_order: 2,
      },
    ],
    tags: ["qa-room-finder", "campus-map"],
    project_progress: "in_progress",
    proposal_approved_on: "2026-01-15",
    publication_date: "",
    publication_link: "",
    deployment_link: "",
    conference: "",
    recommendations: "Evaluate indoor floor transitions in the next phase.",
    lessons_learned: "Keep indoor room geometry separate from static UI routes.",
    study_type: "thesis",
    ...overrides,
  };
}

function makePdfFile(content = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n") {
  return new File([content], "room-finder.pdf", { type: "application/pdf" });
}

function makePacket(payload: Record<string, unknown>, file?: File | null, requestId = VALID_REQUEST_ID) {
  const form = new FormData();
  form.set("payload", JSON.stringify(payload));
  form.set("request_id", requestId);
  if (file) {
    form.set("file", file);
  }
  return form;
}

describe("submitSchoolThesis", () => {
  let tempRoot: string;
  let sqlCalls: unknown[][];
  let txCalls: unknown[][];
  let preflightResult: unknown[];
  let txImpl: (tx: unknown) => Promise<number>;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempRoot = await mkdtemp(path.join(os.tmpdir(), "alexandria-school-upload-"));
    vi.stubEnv("DCISM_THESIS_PDF_DIR", tempRoot);
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(true);
    vi.mocked(requireSession).mockResolvedValue(makeMember());

    sqlCalls = [];
    txCalls = [];
    preflightResult = [];
    txImpl = async (tx) => {
      const txFn = tx as (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>;
      const [inserted] = await txFn`INSERT INTO theses` as { id: number }[];
      return inserted.id;
    };

    const sqlMock = Object.assign(
      vi.fn((firstArg: unknown, ...values: unknown[]) => {
        if (typeof firstArg === "string") {
          return { identifier: firstArg };
        }
        const strings = firstArg as TemplateStringsArray;
        sqlCalls.push([strings.join("?"), ...values]);
        return Promise.resolve(preflightResult);
      }),
      {
        begin: vi.fn(async (callback: (tx: unknown) => Promise<number>) => {
          const txFn = vi.fn((firstArg: unknown, ...values: unknown[]) => {
            if (typeof firstArg === "string") {
              return { identifier: firstArg };
            }
            const strings = firstArg as TemplateStringsArray;
            txCalls.push([strings.join("?"), ...values]);
            if (txCalls.length === 1) {
              return Promise.resolve([{ id: 42 }]);
            }
            return Promise.resolve([]);
          });
          return callback(txFn);
        }),
      },
    );

    sqlMock.begin.mockImplementation(async (callback: (tx: unknown) => Promise<number>) => {
      const txFn = vi.fn((firstArg: unknown, ...values: unknown[]) => {
        if (typeof firstArg === "string") {
          return { identifier: firstArg };
        }
        const strings = firstArg as TemplateStringsArray;
        txCalls.push([strings.join("?"), ...values]);
        if (txCalls.length === 1) {
          return Promise.resolve([{ id: 42 }]);
        }
        return Promise.resolve([]);
      });
      // Default calls callback which executes inserts on txFn; tests may override begin.
      void txImpl;
      return callback(txFn);
    });

    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(tempRoot, { recursive: true, force: true });
  });

  it("rejects submissions when the school upload gate is off", async () => {
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(false);

    const result = await submitSchoolThesis(makePacket(makePayload()));

    expect(result).toEqual({
      data: null,
      error: { code: "NOT_FOUND", message: "School submissions are not enabled." },
    });
    expect(requireSession).not.toHaveBeenCalled();
  });

  it("rejects completed submissions missing a PDF before touching disk or database", async () => {
    const result = await submitSchoolThesis(
      makePacket(
        makePayload({
          project_progress: "completed",
          publication_date: "2026-02-01",
          publication_link: "https://example.invalid/paper",
          conference: "DCISM Colloquium",
        }),
        null,
      ),
    );

    expect(result).toEqual({
      data: null,
      error: { code: "VALIDATION_FAILED", message: "A final PDF is required for completed work." },
    });
    expect(sqlCalls).toHaveLength(0);
    expect(await readdir(tempRoot)).toHaveLength(0);
  });

  it("submits a WIP record without a PDF and inserts thesis, authors, and tags in one transaction", async () => {
    const result = await submitSchoolThesis(makePacket(makePayload(), null));

    expect(result).toEqual({ data: { id: 42, reviewStatus: "for_review" }, error: null });
    // 1 thesis insert + 2 author/adviser inserts + 2 tag inserts + 1 submitted audit = 6 statements
    expect(txCalls).toHaveLength(6);
    expect(await readdir(tempRoot)).toHaveLength(0);
  });

  it("stages and promotes a validated WIP PDF and stores matching size and sha256", async () => {
    const pdfBytes = "%PDF-1.4\nsynthetic-wip-bytes\n";
    const expectedSha = createHash("sha256").update(pdfBytes).digest("hex");

    const result = await submitSchoolThesis(makePacket(makePayload(), makePdfFile(pdfBytes)));

    expect(result).toEqual({ data: { id: 42, reviewStatus: "for_review" }, error: null });
    // 1 thesis + 2 authors + 2 tags + 1 thesis_files + 1 submitted audit = 7 statements
    expect(txCalls).toHaveLength(7);

    const filesOnDisk = await readdir(tempRoot);
    expect(filesOnDisk).toHaveLength(1);
    expect(filesOnDisk[0]).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(await readFile(path.join(tempRoot, filesOnDisk[0]!), "utf8")).toBe(pdfBytes);

    const fileInsertValues = txCalls[5]!;
    expect(fileInsertValues).toContain(filesOnDisk[0]);
    expect(fileInsertValues).toContain(Buffer.byteLength(pdfBytes));
    expect(fileInsertValues).toContain(expectedSha);
  });

  it("recovers an already-committed duplicate submit without writing a second file", async () => {
    preflightResult = [{ id: 77, review_status: "for_review", storage_key: "existing.pdf" }];

    const result = await submitSchoolThesis(makePacket(makePayload(), makePdfFile()));

    expect(result).toEqual({ data: { id: 77, reviewStatus: "for_review" }, error: null });
    expect(await readdir(tempRoot)).toHaveLength(0);
  });

  it("removes only the new attempt file on confirmed database rollback", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const existingCommittedFile = "99999999-9999-4999-8999-999999999999.pdf";
    await (await import("node:fs/promises")).writeFile(
      path.join(tempRoot, existingCommittedFile),
      "%PDF-1.4\nexisting\n",
    );

    const writePool = getSchoolWritePool() as unknown as {
      begin: ReturnType<typeof vi.fn>;
    };
    writePool.begin.mockRejectedValueOnce(Object.assign(new Error("db error"), { code: "40001" }));

    const result = await submitSchoolThesis(makePacket(makePayload(), makePdfFile()));

    expect(result).toEqual({
      data: null,
      error: { code: "DATABASE_ERROR", message: "The school thesis submission could not be completed." },
    });
    expect(await readdir(tempRoot)).toEqual([existingCommittedFile]);
    consoleSpy.mockRestore();
  });

  it("preserves the promoted file if commit outcome is uncertain during verification lookup", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let callIndex = 0;
    const sqlMock = Object.assign(
      vi.fn((firstArg: unknown) => {
        if (typeof firstArg === "string") {
          return { identifier: firstArg };
        }
        callIndex += 1;
        if (callIndex === 1) return Promise.resolve([]);
        return Promise.reject(new Error("connection lost during lookup"));
      }),
      {
        begin: vi.fn(async () => {
          throw new Error("connection dropped on commit");
        }),
      },
    );
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await submitSchoolThesis(makePacket(makePayload(), makePdfFile()));

    expect(result).toEqual({
      data: null,
      error: { code: "DATABASE_ERROR", message: "The school thesis submission could not be completed." },
    });
    expect(await readdir(tempRoot)).toHaveLength(1);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Uncertain commit outcome"),
      expect.objectContaining({ requestId: VALID_REQUEST_ID }),
    );
    consoleSpy.mockRestore();
  });

  it("fails cleanly before DB writes if the PDF directory is misconfigured", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("DCISM_THESIS_PDF_DIR", "relative/invalid");

    const result = await submitSchoolThesis(makePacket(makePayload(), makePdfFile()));

    expect(result).toEqual({
      data: null,
      error: { code: "DATABASE_ERROR", message: "The thesis PDF could not be saved." },
    });
    expect(txCalls).toHaveLength(0);
    consoleSpy.mockRestore();
  });
});

describe("listOwnSchoolSubmissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch");
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(true);
    vi.mocked(requireSession).mockResolvedValue(makeMember());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("maps authors and createdAt timestamp for the active submitter", async () => {
    const sqlMock = vi.fn((firstArg: unknown) => {
      if (typeof firstArg === "string") {
        return { identifier: firstArg };
      }
      return Promise.resolve([
        {
          id: 7,
          title: "Alexandria QA Campus Room Finder",
          authors: ["Alexandria QA Author", "Co-Author"],
          department: "CS",
          study_type: "thesis",
          project_progress: "in_progress",
          review_status: "for_review",
          year: 2026,
          has_primary_pdf: true,
          flagged_comment_count: 2,
          created_at: "2026-12-06 01:41:06.705432+08",
        },
      ]);
    });
    vi.mocked(getSchoolWritePool).mockReturnValue(sqlMock as never);

    const result = await listOwnSchoolSubmissions();

    expect(result).toEqual({
      data: [
        {
          id: 7,
          title: "Alexandria QA Campus Room Finder",
          authors: ["Alexandria QA Author", "Co-Author"],
          department: "CS",
          studyType: "thesis",
          projectProgress: "in_progress",
          reviewStatus: "for_review",
          year: 2026,
          hasPrimaryPdf: true,
          flaggedCommentCount: 2,
          createdAt: "2026-12-06 01:41:06.705432+08",
        },
      ],
      error: null,
    });
  });
});
