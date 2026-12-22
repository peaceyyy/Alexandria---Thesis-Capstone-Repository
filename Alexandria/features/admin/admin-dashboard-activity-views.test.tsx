import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AdminActivityPage from "@/app/(workspace)/admin/activity/page";
import AdminDashboardPage from "@/app/(workspace)/admin/dashboard/page";
import { AdminActivityView } from "@/app/(workspace)/admin/_components/admin-activity-view";
import { AdminDashboardView } from "@/app/(workspace)/admin/_components/admin-dashboard-view";
import { listAdminActivity } from "@/lib/services/admin-activity-service";
import { getAdminDashboardSnapshot } from "@/lib/services/admin-dashboard-service";
import { getCurrentUser } from "@/lib/services/auth-service";
import { listReviewSubmissions } from "@/lib/services/review-service";
import { listSchoolAdminActivity } from "@/lib/services/school-admin-activity-service";
import { getSchoolAdminDashboardSnapshot } from "@/lib/services/school-admin-dashboard-service";
import { listSchoolReviewSubmissions } from "@/lib/services/school-review-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";
import type {
  AdminActivityItem,
  AdminDashboardSnapshot,
  ReviewSubmissionListItem,
} from "@/lib/services/types";

const routerMock = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  redirect: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    prefetch,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    prefetch?: boolean;
    [key: string]: unknown;
  }) => {
    void prefetch;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

vi.mock("@/lib/services/auth-service", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/services/school-thesis-upload-config", () => ({
  isSchoolThesisUploadEnabled: vi.fn(),
}));

vi.mock("@/lib/services/admin-dashboard-service", () => ({
  getAdminDashboardSnapshot: vi.fn(),
}));

vi.mock("@/lib/services/school-admin-dashboard-service", () => ({
  getSchoolAdminDashboardSnapshot: vi.fn(),
}));

vi.mock("@/lib/services/review-service", () => ({
  listReviewSubmissions: vi.fn(),
}));

vi.mock("@/lib/services/school-review-service", () => ({
  listSchoolReviewSubmissions: vi.fn(),
}));

vi.mock("@/lib/services/admin-activity-service", () => ({
  listAdminActivity: vi.fn(),
}));

vi.mock("@/lib/services/school-admin-activity-service", () => ({
  listSchoolAdminActivity: vi.fn(),
}));

const sampleSnapshot: AdminDashboardSnapshot = {
  viewer: { profile_name: "Admin User" },
  metrics: { total_research: 4, pending_docs: 2 },
  recent_uploads: [],
  recent_activity: [
    {
      id: 11,
      thesisId: 42,
      thesisTitle: "Distributed Storage Engine",
      actorName: "Ada Lovelace",
      event: "submitted",
      description: "Submitted thesis for review.",
      occurredAt: "2026-12-14T02:00:00.000Z",
    },
  ],
  research_by_department: [{ department: "CS", count: 4 }],
};

const sampleQueue: ReviewSubmissionListItem[] = [
  {
    id: 42,
    title: "Distributed Storage Engine",
    authors: ["Ada Lovelace"],
    department: "CS",
    studyType: "thesis",
    submittedAt: "2026-12-14T02:00:00.000Z",
    reviewStatus: "for_review",
    year: 2026,
    researchArea: "systems",
    abstractPreview: "Preview text",
    commentCount: 1,
  },
];

const sampleActivityItems: AdminActivityItem[] = [
  {
    id: 21,
    thesisId: 77,
    thesisTitle: "Compiler Optimizations",
    actorName: "Grace Hopper",
    event: "comment_added",
    description: "Added review feedback on abstract.",
    occurredAt: "2026-12-14T02:00:00.000Z",
  },
];

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

describe("AdminDashboardView and AdminActivityView school routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders /school/review/<id> links and Adviser search scope when enabled on AdminDashboardView", () => {
    render(
      <AdminDashboardView
        snapshot={sampleSnapshot}
        reviewQueue={sampleQueue}
        reviewQueueError={null}
        selectedStatus="all"
        selectedDepartment="all"
        selectedResearchArea="all"
        query=""
        searchScope="adviser"
        reviewQueuePage={1}
        reviewQueueTotalPages={1}
        viewerRole="admin"
        reviewBasePath="/school/review"
        supportsAdviserSearch
      />,
    );

    const queueReviewLink = screen.getByRole("link", { name: "Review" });
    expect(queueReviewLink).toHaveAttribute(
      "href",
      "/school/review/42?returnTo=%2Fadmin%2Fdashboard%3Fscope%3Dadviser",
    );

    const activityLink = screen.getByRole("link", {
      name: "Open Distributed Storage Engine review activity",
    });
    expect(activityLink).toHaveAttribute(
      "href",
      "/school/review/42?returnTo=%2Fadmin%2Fdashboard%3Fscope%3Dadviser",
    );

    expect(screen.getByPlaceholderText("Search advisers")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Choose search field" }));
    const adviserButton = screen.getByRole("button", { name: "Adviser" });
    expect(adviserButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Author" }));
    expect(routerMock.replace).toHaveBeenCalledWith("/admin/dashboard?scope=author");
  });

  it("defaults to /admin/review/<id> and hides Adviser search scope when supportsAdviserSearch is false", () => {
    render(
      <AdminDashboardView
        snapshot={sampleSnapshot}
        reviewQueue={sampleQueue}
        reviewQueueError={null}
        selectedStatus="all"
        selectedDepartment="all"
        selectedResearchArea="all"
        query=""
        searchScope="title"
        reviewQueuePage={1}
        reviewQueueTotalPages={1}
        viewerRole="moderator"
      />,
    );

    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/admin/review/42?returnTo=%2Fadmin%2Fdashboard",
    );
    expect(
      screen.getByRole("link", {
        name: "Open Distributed Storage Engine review activity",
      }),
    ).toHaveAttribute("href", "/admin/review/42?returnTo=%2Fadmin%2Fdashboard");

    fireEvent.click(screen.getByRole("button", { name: "Choose search field" }));
    expect(screen.queryByRole("button", { name: "Adviser" })).not.toBeInTheDocument();
  });

  it("renders /school/review/<id> links on AdminActivityView when reviewBasePath is set", () => {
    render(
      <AdminActivityView
        items={sampleActivityItems}
        pagination={{ page: 1, limit: 20, total_count: 40 }}
        reviewBasePath="/school/review"
      />,
    );

    expect(
      screen.getByRole("link", {
        name: "Open Compiler Optimizations review activity",
      }),
    ).toHaveAttribute("href", "/school/review/77");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/activity?page=2",
    );
  });
});

describe("AdminDashboardPage and AdminActivityPage backend dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: {
        id: "admin-1",
        email: "admin@usc.edu.ph",
        profile_name: "Admin User",
        usc_id: 10001,
        role: "admin",
        affiliation: "professor",
        created_at: "2026-12-01T00:00:00.000Z",
      },
      error: null,
    });
    vi.mocked(getSchoolAdminDashboardSnapshot).mockResolvedValue({
      data: sampleSnapshot,
      error: null,
    });
    vi.mocked(listSchoolReviewSubmissions).mockResolvedValue({
      data: sampleQueue,
      error: null,
      meta: { page: 1, limit: 20, total_count: 1 },
    });
    vi.mocked(getAdminDashboardSnapshot).mockResolvedValue({
      data: sampleSnapshot,
      error: null,
    });
    vi.mocked(listReviewSubmissions).mockResolvedValue({
      data: sampleQueue,
      error: null,
      meta: { page: 1, limit: 20, total_count: 1 },
    });
    vi.mocked(listSchoolAdminActivity).mockResolvedValue({
      data: sampleActivityItems,
      error: null,
      meta: { page: 1, limit: 20, total_count: 1 },
    });
    vi.mocked(listAdminActivity).mockResolvedValue({
      data: sampleActivityItems,
      error: null,
      meta: { page: 1, limit: 20, total_count: 1 },
    });
  });

  it("dispatches AdminDashboardPage to school services and adviser search when school upload is enabled", async () => {
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(true);

    const element = await AdminDashboardPage({
      searchParams: Promise.resolve({ q: "Turing", scope: "adviser" }),
    });
    render(element);

    expect(getSchoolAdminDashboardSnapshot).toHaveBeenCalledTimes(1);
    expect(listSchoolReviewSubmissions).toHaveBeenCalledWith(
      expect.objectContaining({ q: "Turing", searchScope: "adviser" }),
    );
    expect(getAdminDashboardSnapshot).not.toHaveBeenCalled();
    expect(listReviewSubmissions).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/school/review/42?returnTo=%2Fadmin%2Fdashboard%3Fq%3DTuring%26scope%3Dadviser",
    );
  });

  it("dispatches AdminDashboardPage to Supabase services and falls back scope=adviser to title when disabled", async () => {
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(false);

    const element = await AdminDashboardPage({
      searchParams: Promise.resolve({ q: "Turing", scope: "adviser" }),
    });
    render(element);

    expect(getAdminDashboardSnapshot).toHaveBeenCalledTimes(1);
    expect(listReviewSubmissions).toHaveBeenCalledWith(
      expect.objectContaining({ q: "Turing", searchScope: "title" }),
    );
    expect(getSchoolAdminDashboardSnapshot).not.toHaveBeenCalled();
    expect(listSchoolReviewSubmissions).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/admin/review/42?returnTo=%2Fadmin%2Fdashboard%3Fq%3DTuring",
    );
  });

  it("dispatches AdminActivityPage to listSchoolAdminActivity when school upload is enabled", async () => {
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(true);

    const element = await AdminActivityPage({
      searchParams: Promise.resolve({ page: "2" }),
    });
    render(element);

    expect(listSchoolAdminActivity).toHaveBeenCalledWith({ page: 2, limit: 20 });
    expect(listAdminActivity).not.toHaveBeenCalled();
    expect(
      screen.getByRole("link", {
        name: "Open Compiler Optimizations review activity",
      }),
    ).toHaveAttribute("href", "/school/review/77");
  });

  it("dispatches AdminActivityPage to Supabase listAdminActivity when school upload is disabled", async () => {
    vi.mocked(isSchoolThesisUploadEnabled).mockResolvedValue(false);

    const element = await AdminActivityPage({
      searchParams: Promise.resolve({ page: "2" }),
    });
    render(element);

    expect(listAdminActivity).toHaveBeenCalledWith({ page: 2, limit: 20 });
    expect(listSchoolAdminActivity).not.toHaveBeenCalled();
    expect(
      screen.getByRole("link", {
        name: "Open Compiler Optimizations review activity",
      }),
    ).toHaveAttribute("href", "/admin/review/77");
  });
});
