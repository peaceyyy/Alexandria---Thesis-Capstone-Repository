// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReviewSubmission } from "@/lib/services/types";
import { ReviewDetailClient, type ReviewDetailActions } from "./review-detail-client";

vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => (
    <a {...props}>{children}</a>
  ),
}));

vi.mock("@/components/ui/toast-provider", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock("@/lib/services/review-service", () => ({
  addReviewComment: vi.fn(),
  adminReplaceSubmissionPdf: vi.fn(),
  adminUpdateSubmissionMetadata: vi.fn(),
  deleteReviewComment: vi.fn(),
  finalizeReviewAcceptance: vi.fn(),
  getReviewSubmission: vi.fn(),
  replaceTeaserThumbnail: vi.fn(),
  setReviewStatus: vi.fn(),
}));

function makeSubmission(overrides: Partial<ReviewSubmission> = {}): ReviewSubmission {
  return {
    id: 7,
    title: "Alexandria Review Submission",
    authors: ["Jane Doe"],
    advisers: ["Dr. Smith"],
    contributorEntries: [],
    department: "Computer Science",
    studyType: "thesis",
    projectProgress: "in_progress",
    proposalApprovedOn: "2026-01-15",
    publicationDate: null,
    publicationLink: null,
    deploymentLink: null,
    conference: null,
    researchArea: "systems",
    tags: ["postgres"],
    abstract: "Abstract text.",
    recommendations: null,
    lessonsLearned: null,
    submittedByUserId: "member-1",
    submittedAt: "2026-12-01T00:00:00.000Z",
    reviewStatus: "for_review",
    primaryFile: {
      fileName: "thesis.pdf",
      fileSize: "1.2 MB",
      pdfUrl: "/api/theses/7/file",
    },
    teaserThumbnail: null,
    fieldComments: [
      {
        id: 11,
        thesisId: 7,
        fieldKey: "study_type",
        comment: "Verify whether this is a capstone.",
        createdByUserId: "mod-1",
        createdByName: "Mod Reviewer",
        createdAt: "2026-12-08T10:00:00.000Z",
        addressedAt: null,
        addressedByUserId: null,
        memberRevisedAt: null,
      },
    ],
    auditEvents: [],
    ...overrides,
  };
}

describe("ReviewDetailClient", () => {
  afterEach(() => {
    cleanup();
  });

  it("disables Approve while revision comments exist and re-enables it immediately after deleting the comment", async () => {
    const user = userEvent.setup();
    const deleteReviewComment = vi.fn(async () => ({
      data: { id: 11, thesisId: 7 },
      error: null,
    }));

    const actions: ReviewDetailActions = {
      addReviewComment: vi.fn(),
      deleteReviewComment,
      getReviewSubmission: vi.fn(),
      setReviewStatus: vi.fn(),
      finalizeReviewAcceptance: vi.fn(),
      adminUpdateSubmissionMetadata: vi.fn(),
    };

    render(
      <ReviewDetailClient
        initialSubmission={makeSubmission()}
        viewerRole="admin"
        viewerId="admin-1"
        actions={actions}
      />,
    );

    const approveButton = screen.getByRole("button", {
      name: /approve this submission/i,
    });
    expect(approveButton).toBeDisabled();

    await user.click(
      screen.getByRole("button", { name: /1 comment on study type/i }),
    );
    expect(
      screen.getByText("Verify whether this is a capstone."),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /remove comment by mod reviewer/i }),
    );

    await waitFor(() => {
      expect(deleteReviewComment).toHaveBeenCalledWith({
        thesisId: 7,
        commentId: 11,
      });
    });

    expect(
      screen.queryByText("Verify whether this is a capstone."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^comment on study type$/i }),
    ).toBeInTheDocument();
    expect(approveButton).toBeEnabled();
  });

  it("keeps Approve enabled when a directly edited field only has a resolved admin correction comment", async () => {
    const user = userEvent.setup();
    const actions: ReviewDetailActions = {
      addReviewComment: vi.fn(),
      deleteReviewComment: vi.fn(),
      getReviewSubmission: vi.fn(),
      setReviewStatus: vi.fn(),
      finalizeReviewAcceptance: vi.fn(),
      adminUpdateSubmissionMetadata: vi.fn(),
    };

    render(
      <ReviewDetailClient
        initialSubmission={makeSubmission({
          fieldComments: [
            {
              id: 21,
              thesisId: 7,
              fieldKey: "study_type",
              comment: "Admin metadata correction: Mistyped",
              createdByUserId: "admin-1",
              createdByName: "Admin User",
              createdAt: "2026-12-08T11:30:00.000Z",
              addressedAt: "2026-12-08T11:30:00.000Z",
              addressedByUserId: "admin-1",
              memberRevisedAt: "2026-12-08T11:30:00.000Z",
            },
          ],
        })}
        viewerRole="admin"
        viewerId="admin-1"
        actions={actions}
      />,
    );

    expect(
      screen.getByRole("button", { name: /approve this submission/i }),
    ).toBeEnabled();

    await user.click(
      screen.getByRole("button", { name: /1 comment on study type/i }),
    );
    expect(
      screen.getByText("Admin metadata correction: Mistyped"),
    ).toBeInTheDocument();
    expect(screen.getByText("Field revised")).toBeInTheDocument();
  });

  it("shows an unavailable note when showTeaserSection is false", () => {
    render(
      <ReviewDetailClient
        initialSubmission={makeSubmission()}
        viewerRole="admin"
        viewerId="admin-1"
        showTeaserSection={false}
        actions={{
          addReviewComment: vi.fn(),
          deleteReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata: vi.fn(),
        }}
      />,
    );

    expect(screen.getByText("Teaser Thumbnail")).toBeInTheDocument();
    expect(
      screen.getByText(/unavailable for now on school submissions/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/replace teaser/i)).not.toBeInTheDocument();
  });

  it("allows admins to replace or attach a primary PDF while hiding that control from moderators", async () => {
    const user = userEvent.setup();
    const updatedSubmission = makeSubmission({
      primaryFile: {
        fileName: "replacement.pdf",
        fileSize: "1.5 MB",
        pdfUrl: "/api/school/theses/7/file",
      },
      fieldComments: [],
    });
    const adminReplaceSubmissionPdf = vi.fn(async () => ({
      data: updatedSubmission,
      error: null,
    }));

    const { rerender } = render(
      <ReviewDetailClient
        initialSubmission={makeSubmission({ primaryFile: null })}
        viewerRole="moderator"
        viewerId="mod-1"
        actions={{
          addReviewComment: vi.fn(),
          deleteReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata: vi.fn(),
          adminReplaceSubmissionPdf,
        }}
      />,
    );

    expect(screen.queryByText(/attach pdf/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/replace pdf/i)).not.toBeInTheDocument();

    rerender(
      <ReviewDetailClient
        initialSubmission={makeSubmission({ primaryFile: null })}
        viewerRole="admin"
        viewerId="admin-1"
        actions={{
          addReviewComment: vi.fn(),
          deleteReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata: vi.fn(),
          adminReplaceSubmissionPdf,
        }}
      />,
    );

    const attachLabel = screen.getByText(/attach pdf/i).closest("label");
    expect(attachLabel).not.toBeNull();
    const input = attachLabel!.querySelector('input[type="file"]') as HTMLInputElement;
    const pdfFile = new File(["%PDF-1.4 replacement"], "replacement.pdf", {
      type: "application/pdf",
    });

    await user.upload(input, pdfFile);

    await waitFor(() => {
      expect(adminReplaceSubmissionPdf).toHaveBeenCalledWith({
        thesisId: 7,
        file: pdfFile,
      });
    });

    expect(screen.getByText("replacement.pdf")).toBeInTheDocument();
    expect(screen.getByText(/replace pdf/i)).toBeInTheDocument();
  });
});
