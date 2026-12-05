import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { getSchoolThesisById } from "@/lib/services/school-thesis-detail";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";
import SchoolThesisDetailsPage from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/app/home/_components/submission-banner", () => ({
  SubmissionBanner: vi.fn(() => null),
}));

vi.mock("@/lib/services/auth-service", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-browse", () => ({
  isSchoolThesisBrowseEnabled: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-detail", () => ({
  getSchoolThesisById: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-upload-config", () => ({
  isSchoolThesisUploadEnabled: vi.fn(),
}));

vi.mock("@/components/layout/thesis-detail-view", () => ({
  ThesisDetailView: vi.fn(() => null),
}));

describe("SchoolThesisDetailsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isSchoolThesisBrowseEnabled).mockResolvedValue(true);
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(false);
    vi.mocked(getCurrentUser).mockResolvedValue({ data: null, error: null });
  });

  it("calls notFound before querying when school browse mode is disabled", async () => {
    vi.mocked(isSchoolThesisBrowseEnabled).mockResolvedValue(false);

    await expect(
      SchoolThesisDetailsPage({
        params: Promise.resolve({ thesisId: "1" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(notFound).toHaveBeenCalledOnce();
    expect(getSchoolThesisById).not.toHaveBeenCalled();
  });

  it("calls notFound when the thesis record is missing or unauthorized", async () => {
    vi.mocked(getSchoolThesisById).mockResolvedValue({
      data: null,
      error: { code: "NOT_FOUND", message: "Thesis not found." },
    });

    await expect(
      SchoolThesisDetailsPage({
        params: Promise.resolve({ thesisId: "2" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(notFound).toHaveBeenCalledOnce();
  });

  it("renders ThesisDetailView with safe returnTo and Slice 2 available sections", async () => {
    const { ThesisDetailView } = await import("@/components/layout/thesis-detail-view");
    vi.mocked(getSchoolThesisById).mockResolvedValue({
      data: {
        id: 1,
        title: "alexandria-qa Completed",
        authors: [],
        year: 2024,
        abstract: "Abstract",
        abstract_preview: "Abstract",
        tags: ["qa-completed"],
        research_area: null,
        department: "CS",
        study_type: "thesis",
        project_progress: "completed",
        proposal_approved_on: "2024-01-15",
        publication_date: "2024-06-15",
        publication_link: "https://example.invalid",
        deployment_link: null,
        conference: "Synthetic QA venue",
        recommendations: null,
        lessons_learned: null,
        reviewStatus: "accepted",
        submittedByUserId: null,
        file_access: {
          has_primary_file: true,
          preview_path: "/api/school/theses/1/file",
          download_path: "/api/school/theses/1/file?download=1",
          download_requires_auth: false,
        },
        related_theses: [],
        teaser_thumbnail: null,
      },
      error: null,
    });

    const element = await SchoolThesisDetailsPage({
      params: Promise.resolve({ thesisId: "1" }),
      searchParams: Promise.resolve({ returnTo: "/home?q=alexandria-qa" }),
    });

    const children = element.props.children as Array<{ type: unknown; props: Record<string, unknown> }>;
    const detailElement = children.find((child) => child?.type === ThesisDetailView);
    expect(detailElement?.props).toMatchObject({
      returnHref: "/home?q=alexandria-qa",
      availableSections: { lessonsLearned: true, relatedTheses: false },
    });

    const unsafeReturnElement = await SchoolThesisDetailsPage({
      params: Promise.resolve({ thesisId: "1" }),
      searchParams: Promise.resolve({ returnTo: "//evil.example" }),
    });
    const unsafeChildren = unsafeReturnElement.props.children as Array<{
      type: unknown;
      props: Record<string, unknown>;
    }>;
    const unsafeDetail = unsafeChildren.find((child) => child?.type === ThesisDetailView);
    expect(unsafeDetail?.props).toMatchObject({
      returnHref: "/home",
    });
  });
});
