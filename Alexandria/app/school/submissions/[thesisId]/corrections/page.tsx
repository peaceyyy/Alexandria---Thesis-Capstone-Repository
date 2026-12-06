import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MemberCorrectionClient } from "@/app/submissions/[thesisId]/corrections/member-correction-client";
import { TaskHeader } from "@/components/layout/task-header";
import { getCurrentUser } from "@/lib/services/auth-service";
import {
  getOwnSchoolSubmissionForCorrection,
  resubmitFlaggedSchoolSubmission,
  saveFlaggedSchoolSubmissionCorrection,
} from "@/lib/services/school-review-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

export default async function SchoolSubmissionCorrectionPage({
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

  const [userResult, submissionResult] = await Promise.all([
    getCurrentUser(),
    getOwnSchoolSubmissionForCorrection(thesisId),
  ]);

  const user = userResult.data;
  if (!user) {
    redirect("/login");
  }

  const submission = submissionResult.data;
  if (submissionResult.error || !submission) {
    return (
      <UnavailablePage
        message={
          submissionResult.error?.message ?? "This school correction workspace is unavailable."
        }
      />
    );
  }

  if (submission.reviewStatus !== "flagged") {
    return (
      <UnavailablePage message="This submission is no longer open for correction." />
    );
  }

  return (
    <main className="min-h-screen bg-[var(--color-surface)] text-[var(--color-text)]">
      <TaskHeader backHref="/school/submissions" backLabel="School submissions" />
      <MemberCorrectionClient
        initialSubmission={submission}
        returnHref="/school/submissions"
        resubmitSuccessHref="/school/submissions?resubmitted=1"
        backLabel="School submissions"
        showTeaserSection={false}
        actions={{
          saveCorrection: saveFlaggedSchoolSubmissionCorrection,
          resubmit: resubmitFlaggedSchoolSubmission,
        }}
      />
    </main>
  );
}

function UnavailablePage({ message }: { message: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#14181c] px-6 text-center text-white">
      <h1 className="text-xl font-bold">Correction workspace unavailable</h1>
      <p className="max-w-md text-sm leading-6 text-white/60">{message}</p>
      <Link
        href="/school/submissions"
        className="text-sm font-semibold text-[#8ec5ff] hover:text-white"
      >
        Back to School Submissions
      </Link>
    </main>
  );
}
