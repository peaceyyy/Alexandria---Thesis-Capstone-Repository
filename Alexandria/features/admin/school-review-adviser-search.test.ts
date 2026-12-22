import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireRole } from "@/lib/services/_guards";
import { listSchoolReviewSubmissions } from "@/lib/services/school-review-service";
import {
  getSchoolWritePool,
  isSchoolThesisUploadEnabled,
} from "@/lib/services/school-thesis-upload-config";

vi.mock("@/lib/services/_guards", () => ({
  requireRole: vi.fn(),
  requireSession: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-upload-config", () => ({
  isSchoolThesisUploadEnabled: vi.fn(),
  getSchoolWritePool: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-files", () => ({
  removePromotedSchoolPdf: vi.fn(),
  SchoolPdfError: class SchoolPdfError extends Error {},
  stageAndPromoteSchoolPdf: vi.fn(),
}));

vi.mock("@/lib/services/school-user-names", () => ({
  loadSupabaseUserNames: vi.fn(),
}));

type SqlFragment = { __fragment: true; text: string; params: unknown[] };

function createMockSql() {
  const executed: Array<{ text: string; params: unknown[] }> = [];

  const sql = (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (typeof strings === "string") {
      return { __fragment: true, text: strings, params: [] } satisfies SqlFragment;
    }
    const params: unknown[] = [];
    const text = strings.reduce((acc, chunk, index) => {
      if (index >= values.length) return acc + chunk;
      const value = values[index];
      if (value && typeof value === "object" && "__fragment" in value) {
        const nested = value as SqlFragment;
        const offsetText = nested.text.replace(/\$(\d+)/g, (_, num) => `$${params.length + Number(num)}`);
        params.push(...nested.params);
        return acc + chunk + offsetText;
      }
      params.push(value);
      return `${acc}${chunk}$${params.length}`;
    }, "");

    if (strings.some((chunk) => chunk.includes("WITH matching AS"))) {
      executed.push({ text, params });
      return Promise.resolve([{ total_count: "0", items: [] }]);
    }

    return { __fragment: true, text, params } satisfies SqlFragment;
  };

  return { sql, executed };
}

describe("listSchoolReviewSubmissions search scopes", () => {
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
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("filters thesis_authors by contribution_role = 'adviser' when searchScope is adviser", async () => {
    const { sql, executed } = createMockSql();
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);

    const result = await listSchoolReviewSubmissions({
      q: "Turing",
      searchScope: "adviser",
    });

    expect(result.error).toBeNull();
    expect(executed[0]?.text).toContain("AND a.contribution_role =");
    expect(executed[0]?.params).toContain("adviser");
    expect(executed[0]?.params).toContain("Turing");
  });

  it("filters thesis_authors by contribution_role = 'author' when searchScope is author", async () => {
    const { sql, executed } = createMockSql();
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);

    const result = await listSchoolReviewSubmissions({
      q: "Lovelace",
      searchScope: "author",
    });

    expect(result.error).toBeNull();
    expect(executed[0]?.text).toContain("AND a.contribution_role =");
    expect(executed[0]?.params).toContain("author");
    expect(executed[0]?.params).toContain("Lovelace");
  });

  it("filters by title when searchScope is title", async () => {
    const { sql, executed } = createMockSql();
    vi.mocked(getSchoolWritePool).mockReturnValue(sql as never);

    const result = await listSchoolReviewSubmissions({
      q: "Compilers",
      searchScope: "title",
    });

    expect(result.error).toBeNull();
    expect(executed[0]?.text).toContain("AND t.title ~*");
    expect(executed[0]?.params).toContain("Compilers");
  });
});
