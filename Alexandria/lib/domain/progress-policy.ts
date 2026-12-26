import { getCurrentCalendarDate, isValidCalendarDate } from "../upload/submission-validation";

export const PROJECT_PROGRESS_VALUES = ["in_progress", "completed"] as const;

export type ProjectProgress = (typeof PROJECT_PROGRESS_VALUES)[number];

export type ProgressRequirementInput = {
  progress: ProjectProgress;
  proposalApprovedOn: string | null | undefined;
  completedOn?: string | null;
  conferencePresentedOn?: string | null;
  publicReleaseEnabled?: boolean;
  publicationDate: string | null | undefined;
  publicationLink: string | null | undefined;
  conference: string | null | undefined;
  hasPrimaryPdf: boolean;
  requireProposalApprovedOn?: boolean;
};

export function isProjectProgress(value: unknown): value is ProjectProgress {
  return typeof value === "string" && PROJECT_PROGRESS_VALUES.includes(value as ProjectProgress);
}

export function isCompletedProgress(progress: ProjectProgress) {
  return progress === "completed";
}

export function getProgressRequirementErrors({
  progress,
  proposalApprovedOn,
  completedOn,
  conferencePresentedOn,
  publicReleaseEnabled = false,
  publicationDate,
  publicationLink,
  conference,
  hasPrimaryPdf,
  requireProposalApprovedOn = true,
}: ProgressRequirementInput): string[] {
  const errors: string[] = [];

  if (requireProposalApprovedOn && !proposalApprovedOn?.trim()) {
    errors.push("Proposal approval date is required for work in progress.");
  }

  if (!isCompletedProgress(progress)) {
    return errors;
  }

  if (!hasPrimaryPdf) {
    errors.push("A final PDF is required for completed work.");
  }
  if (publicReleaseEnabled) {
    const today = getCurrentCalendarDate();
    const hasValidProposalDate = Boolean(
      proposalApprovedOn && isValidCalendarDate(proposalApprovedOn),
    );
    if (completedOn) {
      if (!isValidCalendarDate(completedOn) || completedOn > today) {
        errors.push("Final defense date must be valid and cannot be later than today.");
      } else if (hasValidProposalDate && completedOn < proposalApprovedOn!) {
        errors.push("Final defense date cannot be earlier than the proposal approval date.");
      }
    }
    if (
      conferencePresentedOn
      && isValidCalendarDate(conferencePresentedOn)
      && hasValidProposalDate
      && conferencePresentedOn < proposalApprovedOn!
    ) {
      errors.push("Conference presentation date cannot be earlier than the proposal approval date.");
    }
    return errors;
  }
  if (!publicationDate?.trim()) {
    errors.push("Publication or presentation date is required for completed work.");
  }
  if (!publicationLink?.trim()) {
    errors.push("Publication link is required for completed work.");
  }
  if (!conference?.trim()) {
    errors.push("Conference or venue is required for completed work.");
  }

  return errors;
}

export function getStudyDisplayLabel(progress: ProjectProgress | null | undefined, isPublic?: boolean) {
  if (isPublic) return "Public";
  if (progress === "completed") return "Completed";
  if (progress === "in_progress") return "Work in progress";
  return "Progress unverified";
}

type PublicReleaseEvidence = {
  progress: ProjectProgress | null;
  studyType: "thesis" | "capstone";
  proposalApprovedOn?: string | null;
  completedOn: string | null;
  conferencePresentedOn: string | null;
  conference: string | null;
  hasPrimaryPdf: boolean;
  evidenceConfirmed: boolean;
  today: string;
};

export function getPublicReleaseRequirementErrors(evidence: PublicReleaseEvidence): string[] {
  const errors: string[] = [];
  const hasValidProposalDate = Boolean(
    evidence.proposalApprovedOn && isValidCalendarDate(evidence.proposalApprovedOn),
  );
  if (evidence.progress !== "completed") errors.push("Only completed studies can become public.");
  if (evidence.completedOn) {
    if (!isValidCalendarDate(evidence.completedOn) || evidence.completedOn > evidence.today) {
      errors.push("Final defense date must be valid and cannot be later than today.");
    } else if (hasValidProposalDate && evidence.completedOn < evidence.proposalApprovedOn!) {
      errors.push("Final defense date cannot be earlier than the proposal approval date.");
    }
  }
  if (!evidence.hasPrimaryPdf) errors.push("A final PDF is required.");
  if (evidence.studyType === "thesis") {
    if (evidence.conferencePresentedOn) {
      if (!isValidCalendarDate(evidence.conferencePresentedOn) || evidence.conferencePresentedOn > evidence.today) {
        errors.push("Conference presentation date must be valid and cannot be later than today.");
      } else if (hasValidProposalDate && evidence.conferencePresentedOn < evidence.proposalApprovedOn!) {
        errors.push("Conference presentation date cannot be earlier than the proposal approval date.");
      }
    }
    if (!evidence.conference?.trim()) errors.push("Conference name is required.");
  }
  if (!evidence.evidenceConfirmed) errors.push("Staff must confirm the release requirements and permission to share.");
  return errors;
}
