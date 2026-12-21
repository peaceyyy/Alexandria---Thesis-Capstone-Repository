import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { SubmissionBanner } from "@/app/home/_components/submission-banner";
import { WorkspaceSidebar } from "@/components/layout/workspace-sidebar";
import { WorkflowStatus } from "@/components/ui/workflow-status";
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
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return SUBMISSION_TIME_FORMATTER.format(date);
}

export default async function SchoolSubmissionsPage() {
  if (!(await isSchoolThesisUploadEnabled())) {
    notFound();
  }

  const userResult = await getCurrentUser();
  if (userResult.error || !userResult.data) {
    redirect("/login");
  }

  const user = userResult.data;
  const submissionsResult = await listOwnSchoolSubmissions();
  const items = submissionsResult.data ?? [];
  const flaggedCount = items.filter((item) => item.reviewStatus === "flagged").length;

  return (
    <main className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] xl:h-screen xl:overflow-hidden">
      <Suspense fallback={null}>
        <SubmissionBanner />
      </Suspense>
      <div className="grid min-h-screen grid-cols-1 xl:h-screen xl:grid-cols-[auto_minmax(0,1fr)]">
        <WorkspaceSidebar
          role={user.role}
          profileName={user.profile_name}
          flaggedSubmissionCount={flaggedCount}
          isSchoolUploadEnabled
        />

        <section className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:overflow-y-auto xl:p-8">
          <div className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-separator)] pb-6">
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-extrabold tracking-tight text-[var(--color-text)]">
                  My Submissions
                </h1>
                <p className="mt-1 max-w-2xl text-sm text-[var(--color-text-muted)]">
                  Moderators review each submission and may leave comments if revisions are needed. Check back here for status updates and feedback.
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

            <div className="mt-6 space-y-2.5 text-xs">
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
            </div>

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
                          {item.projectProgress === "completed" ? "Completed" : "Work in progress"} ·{" "}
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
                      <WorkflowStatus status={item.reviewStatus} size="compact" emphasis="quiet" />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
