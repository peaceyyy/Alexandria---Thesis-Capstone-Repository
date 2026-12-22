import "server-only";

import type { CurrentUser } from "../services/types";

export type ThesisAccessRecord = {
  review_status: string | null | undefined;
  project_progress: string | null | undefined;
  submitted_by_user_id?: string | null;
  public_released_at?: string | null;
  public_released_by?: string | null;
};

/**
 * Read permissions only. Resolve the viewer with getCurrentUser/requireSession,
 * never from a request payload. Auth owns active community-account admission.
 * No edit, correction, publication or account-management permission is implied.
 */
export function getThesisAccess(
  record: ThesisAccessRecord,
  viewer: CurrentUser | null,
  publicReleaseEnabled = false,
) {
  const isActiveViewer = Boolean(
    viewer?.id && ["member", "moderator", "admin"].includes(viewer.role),
  );
  const isKnownReviewStatus = [
    "for_review", "flagged", "accepted", "trashed",
  ].includes(record.review_status ?? "");
  const isPublicRecord = record.review_status === "accepted"
    && record.project_progress === "completed"
    && (!publicReleaseEnabled || Boolean(record.public_released_at && record.public_released_by));
  const canBrowse = isPublicRecord || (
    isActiveViewer
    && record.review_status === "accepted"
    && (record.project_progress === "in_progress" || (publicReleaseEnabled && record.project_progress === "completed"))
  );

  const isStaff = isActiveViewer
    && (viewer?.role === "admin" || viewer?.role === "moderator");
  const canReview = isStaff && isKnownReviewStatus
    && (record.review_status !== "trashed" || viewer?.role === "admin");
  const isOwner = isActiveViewer
    && record.submitted_by_user_id === viewer?.id;
  const canReadOwnRecord = isOwner && isKnownReviewStatus
    && record.review_status !== "trashed";
  const canPreviewOwnPdf = isOwner
    && (record.review_status === "for_review" || record.review_status === "flagged");

  return {
    isPublicRecord,
    // Owner/staff exceptions never add pending or unclassified work to browsing.
    canBrowse,
    canReadDetail: canBrowse || canReview || canReadOwnRecord,
    canPreviewPdf: canBrowse || canReview || canPreviewOwnPdf,
    canDownloadPdf: canBrowse || canReview,
    canPreviewCover: canBrowse || canReview || canReadOwnRecord,
  };
}
