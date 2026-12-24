import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { getSchoolThesisFileTarget } from "@/lib/services/school-thesis-detail";
import { openVerifiedSchoolPdf, SchoolPdfError } from "@/lib/services/school-thesis-files";
import type { CurrentUser } from "@/lib/services/types";
import { GET } from "./route";

vi.mock("@/lib/services/auth-service", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-browse", () => ({
  isSchoolThesisBrowseEnabled: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-detail", () => ({
  getSchoolThesisFileTarget: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/school-thesis-files")>()),
  openVerifiedSchoolPdf: vi.fn(),
}));

function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: "member-1",
    email: "member@usc.edu.ph",
    profile_name: "Member",
    usc_id: null,
    role: "member",
    affiliation: "student",
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function pdfStream(text: string) {
  const bytes = new TextEncoder().encode(text);
  return {
    size: bytes.byteLength,
    stream: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  };
}

describe("GET /api/school/theses/:id/file", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_prod_db");
    vi.mocked(isSchoolThesisBrowseEnabled).mockResolvedValue(true);
    vi.mocked(getCurrentUser).mockResolvedValue({ data: null, error: null });
    vi.mocked(openVerifiedSchoolPdf).mockResolvedValue(pdfStream("%PDF-1.4\nhello"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("enforces an explicit release for completed studies on staging and production before opening a PDF", async () => {
    const file = { storage_key: "11111111-2222-4333-8444-555555555555.pdf", content_type: "application/pdf", byte_size: 14 };
    const thesis = { id: 1, title: "Completed", review_status: "accepted", project_progress: "completed", submitted_by_user_id: "owner-1", public_released_at: null, public_released_by: null };

    for (const target of [
      { appEnv: "staging", schema: "alexandria_scratch", host: "https://alexandria-staging.dcism.org" },
      { appEnv: "production", schema: "alexandria_prod_db", host: "https://alexandria.dcism.org" },
    ]) {
      vi.stubEnv("APP_ENV", target.appEnv);
      vi.stubEnv("DCISM_POSTGRES_SCHEMA", target.schema);
      vi.mocked(openVerifiedSchoolPdf).mockClear();
      vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({ data: { thesis, file }, error: null });

      for (const query of ["", "?download=1"]) {
        const response = await GET(new NextRequest(`${target.host}/api/school/theses/1/file${query}`), { params: Promise.resolve({ id: "1" }) });
        expect(response.status).toBe(404);
      }
      expect(openVerifiedSchoolPdf).not.toHaveBeenCalled();

      vi.mocked(openVerifiedSchoolPdf).mockResolvedValue(pdfStream("%PDF-1.4\nhello"));
      vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({ data: { thesis: { ...thesis, public_released_at: "2025-12-01T00:00:00Z", public_released_by: "staff" }, file }, error: null });
      const response = await GET(new NextRequest(`${target.host}/api/school/theses/1/file`), { params: Promise.resolve({ id: "1" }) });
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("returns 404 before querying the database when the school gate is off", async () => {
    vi.mocked(isSchoolThesisBrowseEnabled).mockResolvedValue(false);

    const response = await GET(
      new NextRequest("https://dcism-alexandria.gdgoc.tech/api/school/theses/1/file"),
      { params: Promise.resolve({ id: "1" }) },
    );

    expect(response.status).toBe(404);
    expect(getSchoolThesisFileTarget).not.toHaveBeenCalled();
  });

  it("serves inline preview and attachment download to guests for accepted completed work", async () => {
    vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({
      data: {
        thesis: {
          id: 1,
          title: "alexandria-qa Completed",
          review_status: "accepted",
          project_progress: "completed",
          submitted_by_user_id: "owner-1",
          public_released_at: "2025-12-01T00:00:00Z",
          public_released_by: "staff-1",
        },
        file: {
          storage_key: "11111111-2222-4333-8444-555555555555.pdf",
          content_type: "application/pdf",
          byte_size: 14,
        },
      },
      error: null,
    });

    const inlineRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/1/file"),
      { params: Promise.resolve({ id: "1" }) },
    );
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers.get("content-type")).toBe("application/pdf");
    expect(inlineRes.headers.get("content-disposition")).toBe(
      'inline; filename="alexandria-qa-Completed.pdf"',
    );
    expect(inlineRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await inlineRes.text()).toBe("%PDF-1.4\nhello");

    vi.mocked(openVerifiedSchoolPdf).mockResolvedValue(pdfStream("%PDF-1.4\nhello"));
    const downloadRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/1/file?download=1"),
      { params: Promise.resolve({ id: "1" }) },
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get("content-disposition")).toBe(
      'attachment; filename="alexandria-qa-Completed.pdf"',
    );
  });

  it("returns generic 404 when a guest requests a WIP PDF", async () => {
    vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({
      data: {
        thesis: {
          id: 2,
          title: "alexandria-qa Member WIP",
          review_status: "accepted",
          project_progress: "in_progress",
          submitted_by_user_id: "owner-1",
        },
        file: {
          storage_key: "22222222-2222-4333-8444-555555555555.pdf",
          content_type: "application/pdf",
          byte_size: 14,
        },
      },
      error: null,
    });

    const response = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/2/file"),
      { params: Promise.resolve({ id: "2" }) },
    );

    expect(response.status).toBe(404);
    expect(openVerifiedSchoolPdf).not.toHaveBeenCalled();
  });

  it("allows an active member to open an accepted WIP PDF", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ data: makeUser(), error: null });
    vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({
      data: {
        thesis: {
          id: 2,
          title: "alexandria-qa Member WIP",
          review_status: "accepted",
          project_progress: "in_progress",
          submitted_by_user_id: "owner-1",
        },
        file: {
          storage_key: "22222222-2222-4333-8444-555555555555.pdf",
          content_type: "application/pdf",
          byte_size: 14,
        },
      },
      error: null,
    });

    const response = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/2/file?download=1"),
      { params: Promise.resolve({ id: "2" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="alexandria-qa-Member-WIP.pdf"',
    );
  });

  it("allows owner inline preview on pending submissions while denying download with 404", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: makeUser({ id: "owner-1" }),
      error: null,
    });
    vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({
      data: {
        thesis: {
          id: 3,
          title: "alexandria-qa Pending WIP",
          review_status: "for_review",
          project_progress: "in_progress",
          submitted_by_user_id: "owner-1",
        },
        file: {
          storage_key: "33333333-2222-4333-8444-555555555555.pdf",
          content_type: "application/pdf",
          byte_size: 14,
        },
      },
      error: null,
    });

    const previewRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/3/file"),
      { params: Promise.resolve({ id: "3" }) },
    );
    expect(previewRes.status).toBe(200);

    const downloadRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/3/file?download=1"),
      { params: Promise.resolve({ id: "3" }) },
    );
    expect(downloadRes.status).toBe(404);
  });

  it("denies moderators access to trashed PDFs while allowing admins", async () => {
    vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({
      data: {
        thesis: {
          id: 5,
          title: "alexandria-qa Trashed",
          review_status: "trashed",
          project_progress: "in_progress",
          submitted_by_user_id: "owner-1",
        },
        file: {
          storage_key: "44444444-2222-4333-8444-555555555555.pdf",
          content_type: "application/pdf",
          byte_size: 14,
        },
      },
      error: null,
    });

    vi.mocked(getCurrentUser).mockResolvedValue({
      data: makeUser({ id: "mod-1", role: "moderator" }),
      error: null,
    });
    const modRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/5/file"),
      { params: Promise.resolve({ id: "5" }) },
    );
    expect(modRes.status).toBe(404);

    vi.mocked(getCurrentUser).mockResolvedValue({
      data: makeUser({ id: "admin-1", role: "admin" }),
      error: null,
    });
    const adminRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/5/file"),
      { params: Promise.resolve({ id: "5" }) },
    );
    expect(adminRes.status).toBe(200);
  });

  it("returns controlled errors without leaking paths when file open fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getSchoolThesisFileTarget).mockResolvedValue({
      data: {
        thesis: {
          id: 1,
          title: "alexandria-qa Completed",
          review_status: "accepted",
          project_progress: "completed",
          submitted_by_user_id: "owner-1",
          public_released_at: "2025-12-01T00:00:00Z",
          public_released_by: "staff-1",
        },
        file: {
          storage_key: "11111111-2222-4333-8444-555555555555.pdf",
          content_type: "application/pdf",
          byte_size: 14,
        },
      },
      error: null,
    });

    vi.mocked(openVerifiedSchoolPdf).mockRejectedValueOnce(
      new SchoolPdfError("NOT_FOUND", "Missing"),
    );
    const missingRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/1/file"),
      { params: Promise.resolve({ id: "1" }) },
    );
    expect(missingRes.status).toBe(404);

    vi.mocked(openVerifiedSchoolPdf).mockRejectedValueOnce(
      new SchoolPdfError("SYMLINK_REJECTED", "/data/secret/path"),
    );
    const symlinkRes = await GET(
      new NextRequest("https://alexandria-staging.dcism.org/api/school/theses/1/file"),
      { params: Promise.resolve({ id: "1" }) },
    );
    expect(symlinkRes.status).toBe(500);
    expect(await symlinkRes.json()).toEqual({ error: "The thesis PDF could not be opened." });
    consoleSpy.mockRestore();
  });
});
