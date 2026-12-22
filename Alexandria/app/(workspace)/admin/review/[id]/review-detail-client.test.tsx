// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import Link from "next/link";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudyProgressLabel } from "@/components/ui/study-progress-label";
import type { ReviewSubmission } from "@/lib/services/types";
import { ReviewDetailClient, type ReviewDetailActions } from "./review-detail-client";

const showToastMock = vi.fn();

vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => (
    <a {...props}>{children}</a>
  ),
}));

vi.mock("@/components/ui/toast-provider", () => ({
  useToast: () => ({ showToast: showToastMock }),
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
      screen.getByText(/unavailable for now\./i),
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

  it("asks confirmation before withdrawing public access, emits toasts, and warns on PDF replacement withdrawal", async () => {
    showToastMock.mockReset();
    const user = userEvent.setup();
    const released = makeSubmission({
      reviewStatus: "accepted",
      projectProgress: "completed",
      completedOn: "2026-02-01",
      publicReleased: true,
      releaseVersion: "v1",
      fieldComments: [],
    });
    const setPublicRelease = vi.fn(async () => ({
      data: { ...released, publicReleased: false, releaseVersion: "v2" },
      error: null,
    }));
    const adminReplaceSubmissionPdf = vi.fn(async () => ({
      data: { ...released, publicReleased: false, releaseVersion: "v3" },
      error: null,
    }));

    const { rerender } = render(
      <ReviewDetailClient
        initialSubmission={released}
        viewerRole="admin"
        viewerId="admin-1"
        actions={{
          addReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata: vi.fn(),
          setPublicRelease,
          adminReplaceSubmissionPdf,
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: /withdraw public access/i }));
    expect(setPublicRelease).not.toHaveBeenCalled();

    const dialog = screen.getByRole("dialog", { name: /withdraw public access/i });
    await user.click(within(dialog).getByRole("button", { name: /withdraw public access/i }));

    await waitFor(() => {
      expect(setPublicRelease).toHaveBeenCalledWith(
        expect.objectContaining({ thesisId: 7, makePublic: false }),
      );
    });
    expect(showToastMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringMatching(/public access withdrawn/i) }),
    );

    // Re-render as released and verify PDF replace toast warns about withdrawal.
    showToastMock.mockReset();
    rerender(
      <ReviewDetailClient
        key="re-released"
        initialSubmission={released}
        viewerRole="admin"
        viewerId="admin-1"
        actions={{
          addReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata: vi.fn(),
          setPublicRelease,
          adminReplaceSubmissionPdf,
        }}
      />,
    );

    const replaceInput = screen.getByText(/replace pdf/i).closest("label")!.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(replaceInput, new File(["%PDF-1.4 updated"], "new.pdf", { type: "application/pdf" }));

    await waitFor(() => {
      expect(showToastMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringMatching(/public access withdrawn/i) }),
      );
    });
  });

  it("sends empty string deployment_link when an admin clears it in Direct Edit", async () => {
    const user = userEvent.setup();
    const capstone = makeSubmission({
      studyType: "capstone",
      projectProgress: "completed",
      completedOn: "2026-02-01",
      deploymentLink: "https://demo.example.org",
      publicReleased: false,
      fieldComments: [],
    });
    const adminUpdateSubmissionMetadata = vi.fn(async () => ({
      data: { ...capstone, deploymentLink: null },
      error: null,
    }));

    render(
      <ReviewDetailClient
        initialSubmission={capstone}
        viewerRole="admin"
        viewerId="admin-1"
        actions={{
          addReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata,
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: /edit submission metadata/i }));
    fireEvent.change(screen.getByDisplayValue("https://demo.example.org"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/audit reason/i), { target: { value: "Removed dead link" } });
    await user.click(screen.getByRole("button", { name: /save metadata/i }));

    await waitFor(() => {
      expect(adminUpdateSubmissionMetadata).toHaveBeenCalledWith(
        expect.objectContaining({
          values: expect.objectContaining({ deployment_link: "" }),
        }),
      );
    });
  }, 10000);

  it("omits University only on Progress unverified and stops Enter/Space from navigating a parent link", async () => {
    const onLinkClick = vi.fn((event: React.MouseEvent) => event.preventDefault());

    render(
      <Link href="/school/theses/1" onClick={onLinkClick}>
        <StudyProgressLabel progress={null} publicReleased={false} showAccess />
      </Link>,
    );

    expect(screen.getByText("Progress unverified")).toBeInTheDocument();
    expect(screen.queryByText(/university only/i)).not.toBeInTheDocument();

    const infoIcon = screen.getByRole("img", { name: /academic progress has not been verified/i });
    infoIcon.focus();
    const enterEvent = fireEvent.keyDown(infoIcon, { key: "Enter" });
    expect(enterEvent).toBe(false);
    const spaceEvent = fireEvent.keyDown(infoIcon, { key: " " });
    expect(spaceEvent).toBe(false);
    expect(onLinkClick).not.toHaveBeenCalled();
  });

  it("avoids false-positive revocation warnings on capstone conference, disables non-applicable Direct Edit fields, and labels collapsed accepted dot Accepted", async () => {
    const releasedCapstone = makeSubmission({
      reviewStatus: "accepted",
      studyType: "capstone",
      projectProgress: "completed",
      completedOn: "2026-02-01",
      conference: null,
      publicReleased: true,
      fieldComments: [],
    });

    render(
      <ReviewDetailClient
        initialSubmission={releasedCapstone}
        viewerRole="admin"
        viewerId="admin-1"
        actions={{
          addReviewComment: vi.fn(),
          getReviewSubmission: vi.fn(),
          setReviewStatus: vi.fn(),
          finalizeReviewAcceptance: vi.fn(),
          adminUpdateSubmissionMetadata: vi.fn(),
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /collapse review panel/i }));
    expect(screen.getByLabelText("Status: accepted")).toHaveAttribute("title", "Accepted");

    fireEvent.click(screen.getByRole("button", { name: /expand review panel/i }));
    fireEvent.click(screen.getByRole("button", { name: /edit submission metadata/i }));

    expect(screen.getByText("Not applicable for capstones.")).toBeInTheDocument();
    expect(screen.queryByText(/saving these changes will withdraw public access/i)).not.toBeInTheDocument();

    // Switching to Work in progress disables Final Defense Date with a clear note and triggers the revocation alert.
    const progressSelect = screen.getByDisplayValue("Completed");
    fireEvent.change(progressSelect, { target: { value: "in_progress" } });
    expect(await screen.findByRole("button", { name: /select final defense date/i })).toBeDisabled();
    expect(screen.getAllByText(/will be cleared when saved as work in progress/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("alert")).toHaveTextContent(/saving these changes will withdraw public access/i);
  });
});
