// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewSubmission } from "@/lib/services/types";
import { MemberCorrectionClient } from "./member-correction-client";

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: mocks.back, push: mocks.push }),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => (
    <a {...props}>{children}</a>
  ),
}));

vi.mock("@/components/review/comment-side-panel", () => ({
  CommentSidePanel: () => null,
}));

vi.mock("@/components/review/review-audit-timeline", () => ({
  ReviewAuditTimeline: () => null,
}));

vi.mock("@/components/review/reviewable-field", () => ({
  ReviewableField: ({ label, children }: { label: string; children: React.ReactNode }) => (
    <section>
      <span>{label}</span>
      {children}
    </section>
  ),
}));

vi.mock("@/components/research/research-area-multi-select", () => ({
  ResearchAreaMultiSelect: () => null,
}));

vi.mock("@/lib/services/review-service", () => ({
  replaceFlaggedSubmissionPdf: vi.fn(),
  replaceTeaserThumbnail: vi.fn(),
  resubmitFlaggedSubmission: vi.fn(),
  saveFlaggedSubmissionCorrection: vi.fn(),
  updateFlaggedSubmission: vi.fn(),
}));

const submission = {
  id: "thesis-1",
  title: "Original title",
  department: "CS",
  studyType: "thesis",
  publicationDate: "2026-07-01",
  publicationLink: null,
  conference: null,
  researchArea: "web_development",
  abstract: "Abstract",
  recommendations: null,
  lessonsLearned: null,
  tags: [],
  authors: ["Jane Doe"],
  advisers: [],
  contributorEntries: [],
  fieldComments: [],
  auditEvents: [],
  primaryFile: null,
  reviewStatus: "flagged",
} as unknown as ReviewSubmission;

describe("MemberCorrectionClient", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    mocks.push.mockReset();
    mocks.back.mockReset();
  });

  it("asks before leaving a correction draft with unsaved changes", async () => {
    const user = userEvent.setup();
    render(<MemberCorrectionClient initialSubmission={submission} />);

    await user.type(screen.getByDisplayValue("Original title"), " revised");
    await user.click(screen.getByRole("link", { name: /my submissions/i }));

    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /discard unsaved changes/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /keep editing/i }));
    expect(screen.queryByRole("dialog", { name: /discard unsaved changes/i })).not.toBeInTheDocument();
  });

  it("opens the discard confirmation when browser back is used with unsaved changes", async () => {
    const user = userEvent.setup();
    render(<MemberCorrectionClient initialSubmission={submission} />);

    await user.type(screen.getByDisplayValue("Original title"), " revised");
    fireEvent.popState(window);

    expect(screen.getByRole("dialog", { name: /discard unsaved changes/i })).toBeInTheDocument();
  });

  it("shows an unavailable note when showTeaserSection is false", () => {
    render(
      <MemberCorrectionClient
        initialSubmission={submission}
        showTeaserSection={false}
      />,
    );

    expect(screen.getByText("Teaser thumbnail")).toBeInTheDocument();
    expect(
      screen.getByText(/unavailable for now\./i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/choose teaser image/i)).not.toBeInTheDocument();
  });

  it("keeps fields with moderator comments visible and preserves draft values when toggling progress", async () => {
    const user = userEvent.setup();
    const stagingCompleted = {
      ...submission,
      id: 7,
      projectProgress: "completed",
      proposalApprovedOn: "2026-01-15",
      completedOn: "2026-03-01",
      conferencePresentedOn: "2026-04-01",
      conference: "ICCS 2026",
      publicationDate: "2026-05-01",
      publicationLink: "https://example.org/paper",
      publicReleased: false,
      fieldComments: [
        {
          id: 1,
          thesisId: 7,
          fieldKey: "conference",
          comment: "Include full venue name.",
          createdByUserId: "mod-1",
          createdByName: "Mod",
          createdAt: "2026-05-02T00:00:00Z",
          addressedAt: null,
          addressedByUserId: null,
          memberRevisedAt: null,
        },
        {
          id: 2,
          thesisId: 7,
          fieldKey: "completed_on",
          comment: "Verify final defense date.",
          createdByUserId: "mod-1",
          createdByName: "Mod",
          createdAt: "2026-05-02T00:00:00Z",
          addressedAt: null,
          addressedByUserId: null,
          memberRevisedAt: null,
        },
      ],
    } as unknown as ReviewSubmission;

    render(<MemberCorrectionClient initialSubmission={stagingCompleted} />);

    const progressSelect = screen.getByDisplayValue("Completed");
    await user.selectOptions(progressSelect, "in_progress");

    // Fields with moderator comments stay visible (disabled) instead of vanishing.
    expect(screen.getByText("Conference")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ICCS 2026")).toBeDisabled();
    expect(screen.getByText("Final defense date")).toBeInTheDocument();
    expect(screen.getByDisplayValue("2026-03-01")).toBeDisabled();

    // Switching back to Completed preserves the typed draft without wiping it.
    await user.selectOptions(progressSelect, "completed");
    expect(screen.getByDisplayValue("ICCS 2026")).toBeEnabled();
    expect(screen.getByDisplayValue("2026-03-01")).toBeEnabled();
    expect(screen.getByDisplayValue("https://example.org/paper")).toBeInTheDocument();
  });

  it("sends empty string deployment_link when cleared on a capstone so the server clears it", async () => {
    const user = userEvent.setup();
    const saveCorrection = vi.fn(async () => ({ data: stagingCapstone, error: null }));
    const stagingCapstone = {
      ...submission,
      id: 9,
      studyType: "capstone",
      projectProgress: "completed",
      proposalApprovedOn: "2026-01-15",
      completedOn: "2026-03-01",
      deploymentLink: "https://old-demo.example.org",
      publicReleased: false,
    } as unknown as ReviewSubmission;

    render(
      <MemberCorrectionClient
        initialSubmission={stagingCapstone}
        actions={{ saveCorrection, resubmit: vi.fn() }}
      />,
    );

    const deploymentInput = screen.getByDisplayValue("https://old-demo.example.org");
    await user.clear(deploymentInput);
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(saveCorrection).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({ deployment_link: "" }),
      }),
    );
  });

  it("clears the saved notice when a contributor is edited and disables deployment_link on WIP capstones", async () => {
    const wipCapstone = {
      ...submission,
      id: 12,
      studyType: "capstone",
      projectProgress: "in_progress",
      proposalApprovedOn: "2026-01-15",
      deploymentLink: "https://old-demo.example.org",
      publicReleased: false,
      contributorEntries: [
        {
          user_id: null,
          display_name: "Jane Doe",
          contribution_role: "author",
          sort_order: 0,
        },
      ],
      fieldComments: [
        {
          id: 5,
          thesisId: 12,
          fieldKey: "deployment_link",
          comment: "Check deployment link.",
          createdByUserId: "mod-1",
          createdByName: "Mod",
          createdAt: "2026-05-02T00:00:00Z",
          addressedAt: null,
          addressedByUserId: null,
          memberRevisedAt: null,
        },
      ],
    } as unknown as ReviewSubmission;
    const saveCorrection = vi.fn(async () => ({ data: wipCapstone, error: null }));

    render(
      <MemberCorrectionClient
        initialSubmission={wipCapstone}
        actions={{ saveCorrection, resubmit: vi.fn() }}
      />,
    );

    const deploymentInput = screen.getByDisplayValue("https://old-demo.example.org");
    expect(deploymentInput).toBeDisabled();
    expect(screen.getByText(/no longer applicable — review comment preserved/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    const savedNotice = await screen.findByText(/draft saved\./i);
    expect(savedNotice).toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue("Jane Doe"), { target: { value: "Jane M. Doe" } });
    expect(screen.queryByText(/draft saved\./i)).not.toBeInTheDocument();
  });
});
