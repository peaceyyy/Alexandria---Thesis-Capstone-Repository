import { describe, expect, it, vi } from "vitest";
import { getProgressRequirementErrors, getPublicReleaseRequirementErrors, getStudyDisplayLabel } from "./progress-policy";
import { getThesisAccess } from "../auth/thesis-access";
import type { CurrentUser } from "../services/types";

vi.mock("server-only", () => ({}));

const member = { id: "member", role: "member" } as CurrentUser;
const completed = {
  project_progress: "completed", review_status: "accepted",
  public_released_at: null, public_released_by: null,
};

describe("staging public release", () => {
  it("requires completion and a final PDF without requiring publication", () => {
    expect(getProgressRequirementErrors({
      progress: "completed", proposalApprovedOn: "2025-05-01", completedOn: "2025-11-01",
      publicationDate: null, publicationLink: null, conference: null,
      hasPrimaryPdf: true, publicReleaseEnabled: true,
    })).toEqual([]);
  });

  it("allows only the university to read an unreleased accepted completed study", () => {
    expect(getThesisAccess(completed, null, true).canBrowse).toBe(false);
    expect(getThesisAccess(completed, null, true).canReadDetail).toBe(false);
    expect(getThesisAccess(completed, null, true).canPreviewPdf).toBe(false);
    expect(getThesisAccess(completed, member, true).canDownloadPdf).toBe(true);
    expect(getThesisAccess(completed, null).canBrowse).toBe(true);
  });

  it("allows public access after release and withdraws access when approval is cleared", () => {
    const released = { ...completed, public_released_at: "2025-11-10T00:00:00Z", public_released_by: "moderator" };
    expect(getThesisAccess(released, null, true).canDownloadPdf).toBe(true);
    expect(getThesisAccess({ ...released, review_status: "trashed" }, null, true).canDownloadPdf).toBe(false);
    expect(getThesisAccess(completed, null, true).canDownloadPdf).toBe(false);
  });

  it("allows completed work with a final PDF even when final defense date is omitted", () => {
    expect(getProgressRequirementErrors({
      progress: "completed", proposalApprovedOn: "2025-05-01", completedOn: null,
      publicationDate: null, publicationLink: null, conference: null,
      hasPrimaryPdf: true, publicReleaseEnabled: true,
    })).toEqual([]);
  });

  it("allows missing proposal approval date when admin override disables requiring it", () => {
    expect(getProgressRequirementErrors({
      progress: "in_progress", proposalApprovedOn: null,
      publicationDate: null, publicationLink: null, conference: null,
      hasPrimaryPdf: false, publicReleaseEnabled: true, requireProposalApprovedOn: false,
    })).toEqual([]);
  });

  it("requires conference name for a thesis without requiring presentation or defense dates", () => {
    const evidence = {
      progress: "completed", completedOn: null, conferencePresentedOn: null,
      conference: null, hasPrimaryPdf: true, evidenceConfirmed: true, today: "2025-12-01",
    } as const;
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "thesis" })).toEqual(["Conference name is required."]);
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "thesis", conference: "Conference" })).toEqual([]);
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "capstone" })).toEqual([]);
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "capstone", evidenceConfirmed: false })).not.toEqual([]);
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "thesis", conference: "Conference", conferencePresentedOn: "2025-11-10" })).toEqual([]);
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "thesis", conference: "Conference", conferencePresentedOn: "2025-12-30" })).not.toEqual([]);
    expect(getPublicReleaseRequirementErrors({ ...evidence, studyType: "capstone", completedOn: "2025-12-30" })).not.toEqual([]);
  });

  it("labels unknown progress as unverified instead of work in progress", () => {
    expect(getStudyDisplayLabel(null)).toBe("Progress unverified");
    expect(getStudyDisplayLabel(undefined)).toBe("Progress unverified");
    expect(getStudyDisplayLabel("in_progress")).toBe("Work in progress");
    expect(getStudyDisplayLabel("completed")).toBe("Completed");
    expect(getStudyDisplayLabel(null, true)).toBe("Public");
  });

  it("rejects defense or conference presentation dates earlier than proposal approval", () => {
    expect(getProgressRequirementErrors({
      progress: "completed",
      proposalApprovedOn: "2025-09-01",
      completedOn: "2025-08-01",
      publicationDate: null,
      publicationLink: null,
      conference: null,
      hasPrimaryPdf: true,
      publicReleaseEnabled: true,
    })).toContain("Final defense date cannot be earlier than the proposal approval date.");

    expect(getPublicReleaseRequirementErrors({
      progress: "completed",
      studyType: "thesis",
      proposalApprovedOn: "2025-09-01",
      completedOn: "2025-10-01",
      conferencePresentedOn: "2025-08-15",
      conference: "IEEE TENCON",
      hasPrimaryPdf: true,
      evidenceConfirmed: true,
      today: "2025-12-01",
    })).toContain(
      "Conference presentation date cannot be earlier than the proposal approval date.",
    );

    expect(getProgressRequirementErrors({
      progress: "completed",
      proposalApprovedOn: "2025-09-01",
      completedOn: "2025-10-01",
      conferencePresentedOn: "2025-08-15",
      publicationDate: null,
      publicationLink: null,
      conference: "IEEE TENCON",
      hasPrimaryPdf: true,
      publicReleaseEnabled: true,
    } as Parameters<typeof getProgressRequirementErrors>[0])).toContain(
      "Conference presentation date cannot be earlier than the proposal approval date.",
    );
  });
});
