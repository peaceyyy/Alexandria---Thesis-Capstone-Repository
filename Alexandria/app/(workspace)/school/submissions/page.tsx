import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { SubmissionBanner } from "@/components/layout/submission-banner";
import { WorkflowStatus } from "@/components/ui/workflow-status";
import { StudyProgressLabel } from "@/components/ui/study-progress-label";
import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";
import { getCurrentUser } from "@/lib/services/auth-service";
import { listOwnSchoolSubmissions } from "@/lib/services/school-submission-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

const SUBMISSION_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatSubmissionTimestamp(value: string): string | null {
  const normalized = value
    .trim()
    .replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/, "$1T$2")
    .replace(/(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2})$/, "$1:00")
    .replace(/(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2})(\d{2})$/, "$1:$2");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return SUBMISSION_TIME_FORMATTER.format(date);
}

export default async function SchoolSubmissionsPage() {
  const [schoolUploadEnabled, userResult] = await Promise.all([
    isSchoolThesisUploadEnabled(),
    getCurrentUser(),
  ]);
  if (!schoolUploadEnabled) {
    notFound();
  }

  if (userResult.error || !userResult.data) {
    redirect("/login");
  }

  const submissionsResult = await listOwnSchoolSubmissions();
  const items = submissionsResult.data ?? [];

  return (
    <>
      <Suspense fallback={null}>
        <SubmissionBanner />
      </Suspense>
      <section className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8">
          <div className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-separator)] pb-6">
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-extrabold tracking-tight text-[var(--color-text)]">
                  My Submissions
                </h1>
                <p className="mt-1 max-w-2xl text-sm text-[var(--color-text-muted)]">
                  {isSchoolPublicReleaseEnabled() && userResult.data.role === "admin"
                    ? "New administrator submissions are accepted automatically. Check back here for your studies and their access status."
                    : "Moderators review each submission and may leave comments if revisions are needed. Check back here for status updates and feedback."}
                </p>
              </div>
              <Link
                href="/school/upload"
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md bg-[var(--color-brand)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-brand-bright)]"
              >
                <Plus size={15} aria-hidden />
                Submit a thesis
              </Link>
            </div>

            {isSchoolPublicReleaseEnabled() ? <div className="mt-6 space-y-2 text-xs text-[var(--color-text-muted)]">
              <p><strong>Work in progress</strong> · Thesis 1 or Capstone 1 proposal approved. University only after review.</p>
              <p><strong>Completed</strong> · Final defense passed. University only after review.</p>
              <p><strong>Public</strong> · Staff verified release requirements. Available to everyone.</p>
            </div> : <div className="mt-6 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-[0.42rem] h-2 w-2 shrink-0 rounded-full bg-[var(--color-success)]"
                  aria-hidden
                />
                <p className="leading-relaxed text-[var(--color-text-muted)]">
                  <strong className="font-semibold text-[var(--color-text)]">
                    Published / Completed
                  </strong>{" "}
                  — Papers already published or presented at a conference. Visible to everyone, including guests, once approved.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-[0.42rem] h-2 w-2 shrink-0 rounded-full bg-[var(--color-chip-yellow-text)]"
                  aria-hidden
                />
                <p className="leading-relaxed text-[var(--color-text-muted)]">
                  <strong className="font-semibold text-[var(--color-text)]">
                    Work in progress
                  </strong>{" "}
                  — Approved proposals (such as Thesis 1) not yet published or presented. Visible only to signed-in USC members once approved.
                </p>
              </div>
            </div>}

            {submissionsResult.error ? (
              <div
                role="alert"
                className="mt-8 rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface-alt)] p-6 text-sm text-[var(--color-text-muted)]"
              >
                {submissionsResult.error.message}
              </div>
            ) : items.length === 0 ? (
              <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-separator-mid)] px-6 py-14 text-center">
                <FileText size={32} className="mb-3 text-[var(--color-text-muted)]/60" aria-hidden />
                <h2 className="text-base font-semibold text-[var(--color-text)]">
                  No submissions yet
                </h2>
                <p className="mt-1 max-w-sm text-sm text-[var(--color-text-muted)]">
                  Submit a work-in-progress or completed thesis to send it for moderator review.
                </p>
              </div>
            ) : (
              <div className="mt-8 divide-y divide-[var(--color-separator)] rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]">
                {items.map((item) => {
                  const submittedAt = formatSubmissionTimestamp(item.createdAt);
                  const authorsText = item.authors.join(" • ");

                  const rowHref = item.reviewStatus === "flagged"
                    ? `/school/submissions/${item.id}/corrections`
                    : `/school/theses/${item.id}`;

                  return (
                    <Link
                      key={item.id}
                      href={rowHref}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--color-text)]/[0.03]"
                    >
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-base font-bold text-[var(--color-text)]">
                          {item.title}
                        </h2>
                        {authorsText && (
                          <p className="mt-1 truncate text-sm text-[var(--color-text-muted)]">
                            {authorsText}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                          {item.department} · {item.studyType === "capstone" ? "Capstone" : "Thesis"} ·{" "}
                          <StudyProgressLabel progress={item.projectProgress} publicReleased={item.publicReleased} showAccess={item.reviewStatus === "accepted"} /> ·{" "}
                          {item.year} · {item.hasPrimaryPdf ? "PDF attached" : "No PDF"}
                          {submittedAt ? ` · Submitted ${submittedAt}` : ""}
                        </p>
                        {item.reviewStatus === "flagged" && (
                          <p className="mt-1 text-xs font-semibold text-[var(--color-danger)]">
                            {item.flaggedCommentCount > 0
                              ? `${item.flaggedCommentCount} feedback item${item.flaggedCommentCount === 1 ? "" : "s"} need revision — click to edit & resubmit`
                              : "Flagged for revision — click to edit & resubmit"}
                          </p>
                        )}
                      </div>
                      <WorkflowStatus status={item.reviewStatus} size="compact" emphasis="quiet" publicReleaseEnabled={item.publicReleased !== undefined} />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
      </section>
    </>
  );
}
