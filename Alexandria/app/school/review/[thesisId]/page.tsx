import { notFound, redirect } from "next/navigation";
import { AdminDataState } from "@/app/(workspace)/admin/_components/admin-data-state";
import { ReviewDetailClient } from "@/app/(workspace)/admin/review/[id]/review-detail-client";
import { getCurrentUser } from "@/lib/services/auth-service";
import {
  addSchoolReviewComment,
  adminReplaceSchoolSubmissionPdf,
  adminUpdateSchoolSubmissionMetadata,
  deleteSchoolReviewComment,
  finalizeSchoolReviewAcceptance,
  getSchoolReviewSubmission,
  setSchoolReviewStatus,
  setSchoolPublicRelease,
} from "@/lib/services/school-review-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

export default async function SchoolReviewDetailPage({
  params,
}: {
  params: Promise<{ thesisId: string }>;
}) {
  if (!(await isSchoolThesisUploadEnabled())) {
    notFound();
  }

  const { thesisId: rawId } = await params;
  const thesisId = Number(rawId);
  if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
    notFound();
  }

  const [viewerResult, submissionResult] = await Promise.all([
    getCurrentUser(),
    getSchoolReviewSubmission(thesisId),
  ]);

  const viewer = viewerResult.data;
  if (!viewer) {
    redirect("/login");
  }
  if (viewer.role !== "admin" && viewer.role !== "moderator") {
    redirect("/home");
  }

  if (submissionResult.error || !submissionResult.data) {
    return (
      <div className="flex flex-col gap-6 p-8">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Review Submission</h1>
        <AdminDataState
          title="Submission unavailable"
          message={
            submissionResult.error?.message ?? "The submission could not be loaded for review."
          }
        />
      </div>
    );
  }

  const submission = submissionResult.data;
  const isModeratorOwnSubmission =
    viewer.role === "moderator" && submission.submittedByUserId === viewer.id;

  return (
    <>
      {isModeratorOwnSubmission && (
        <div className="border-b border-[var(--color-separator)] bg-[var(--color-surface-alt)] px-8 py-2.5 text-xs text-[var(--color-text-muted)]">
          Viewing your own submission: another moderator or an administrator must leave review feedback.
        </div>
      )}
      <ReviewDetailClient
        initialSubmission={submission}
        viewerRole={viewer.role}
        viewerId={viewer.id}
        backHref="/school/review"
        backLabel="Back to queue"
        showTeaserSection={false}
        canCommentOverride={!isModeratorOwnSubmission}
        actions={{
          addReviewComment: addSchoolReviewComment,
          deleteReviewComment: deleteSchoolReviewComment,
          getReviewSubmission: getSchoolReviewSubmission,
          setReviewStatus: setSchoolReviewStatus,
          setPublicRelease: setSchoolPublicRelease,
          finalizeReviewAcceptance: finalizeSchoolReviewAcceptance,
          adminUpdateSubmissionMetadata: adminUpdateSchoolSubmissionMetadata,
          adminReplaceSubmissionPdf: adminReplaceSchoolSubmissionPdf,
        }}
      />
    </>
  );
}
