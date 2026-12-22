import type { ReviewFieldKey } from "@/components/review/types";

export type CommentCorrectionState = "needs_attention" | "revised";

export type CorrectionSummary = {
  totalComments: number;
  revisedCommentCount: number;
  pendingRevisionCommentCount: number;
};

type CorrectionComment = {
  memberRevisedAt: string | null;
};

export function getCommentCorrectionState(
  comment: CorrectionComment,
): CommentCorrectionState {
  if (comment.memberRevisedAt) {
    return "revised";
  }

  return "needs_attention";
}

export function getCorrectionSummary(
  comments: CorrectionComment[],
): CorrectionSummary {
  const revisedCommentCount = comments.filter(
    (comment) => comment.memberRevisedAt,
  ).length;
  const pendingRevisionCommentCount = comments.length - revisedCommentCount;

  return {
    totalComments: comments.length,
    revisedCommentCount,
    pendingRevisionCommentCount,
  };
}

export type DirectEditMetadataSnapshot = {
  title: string;
  department: string;
  studyType: string;
  projectProgress: string | null;
  proposalApprovedOn: string | null;
  completedOn?: string | null;
  conferencePresentedOn?: string | null;
  publicationDate: string | null;
  publicationLink: string | null;
  deploymentLink: string | null;
  conference: string | null;
  researchArea: string | null;
  abstract: string | null;
  recommendations: string | null;
  lessonsLearned: string | null;
  tags?: string[] | null;
  authors?: string[];
  advisers?: string[];
};

function arraysEqual(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((value, index) => value === right[index]);
}

export function getDirectlyEditedReviewFieldKeys(
  before: DirectEditMetadataSnapshot,
  after: DirectEditMetadataSnapshot,
): ReviewFieldKey[] {
  const edited: ReviewFieldKey[] = [];
  const scalarPairs: Array<
    [
      Exclude<keyof DirectEditMetadataSnapshot, "tags" | "authors" | "advisers">,
      ReviewFieldKey,
    ]
  > = [
    ["title", "title"],
    ["department", "department"],
    ["studyType", "study_type"],
    ["projectProgress", "project_progress"],
    ["proposalApprovedOn", "proposal_approved_on"],
    ["completedOn", "completed_on"],
    ["conferencePresentedOn", "conference_presented_on"],
    ["publicationDate", "publication_date"],
    ["publicationLink", "publication_link"],
    ["deploymentLink", "deployment_link"],
    ["conference", "conference"],
    ["researchArea", "research_area"],
    ["abstract", "abstract"],
    ["recommendations", "recommendations"],
    ["lessonsLearned", "lessons_learned"],
  ];

  for (const [snapshotKey, fieldKey] of scalarPairs) {
    if ((before[snapshotKey] ?? null) !== (after[snapshotKey] ?? null)) {
      edited.push(fieldKey);
    }
  }

  if (after.authors != null && !arraysEqual(before.authors ?? [], after.authors)) {
    edited.push("authors");
  }
  if (after.advisers != null && !arraysEqual(before.advisers ?? [], after.advisers)) {
    edited.push("advisers");
  }
  if (after.tags != null && !arraysEqual(before.tags ?? [], after.tags)) {
    edited.push("tags");
  }

  return edited;
}
