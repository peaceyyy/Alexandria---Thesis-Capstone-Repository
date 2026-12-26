import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StatusBadge } from "@/app/(workspace)/admin/_components/status-badge";
import { StudyProgressLabel } from "@/components/ui/study-progress-label";
import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";
import { getCurrentUser } from "@/lib/services/auth-service";
import { listSchoolReviewSubmissions } from "@/lib/services/school-review-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";
import type { ReviewStatus } from "@/lib/services/types";

export const dynamic = "force-dynamic";

type QueueStatusFilter = ReviewStatus | "all";

function firstValue(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function parseStatus(value?: string | string[]): QueueStatusFilter {
  const raw = firstValue(value);
  return raw === "for_review" || raw === "flagged" || raw === "accepted" || raw === "trashed"
    ? raw
    : "for_review";
}

function formatDate(value: string): string {
  const normalized = value
    .trim()
    .replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/, "$1T$2")
    .replace(/(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2})$/, "$1:00")
    .replace(/(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2})(\d{2})$/, "$1:$2");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export default async function SchoolReviewQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; q?: string | string[] }>;
}) {
  const [schoolUploadEnabled, userResult, params] = await Promise.all([
    isSchoolThesisUploadEnabled(),
    getCurrentUser(),
    searchParams,
  ]);
  if (!schoolUploadEnabled) {
    notFound();
  }

  const viewer = userResult.data;
  if (!viewer) {
    redirect("/login");
  }
  if (viewer.role !== "admin" && viewer.role !== "moderator") {
    redirect("/home");
  }

  const requestedStatus = parseStatus(params.status);
  if (requestedStatus === "trashed" && viewer.role !== "admin") {
    redirect("/school/review");
  }

  const query = firstValue(params.q)?.trim() ?? "";
  const listResult = await listSchoolReviewSubmissions({
    reviewStatus: requestedStatus === "all" ? undefined : requestedStatus,
    q: query || undefined,
    page: 1,
    limit: 50,
  });

  const items = listResult.data ?? [];
  const queueParams = new URLSearchParams();
  if (requestedStatus !== "for_review") queueParams.set("status", requestedStatus);
  if (query) queueParams.set("q", query);
  const currentQueueSearch = queueParams.toString();
  const currentQueueUrl = currentQueueSearch
    ? `/school/review?${currentQueueSearch}`
    : "/school/review";
  const encodedReturnTo = encodeURIComponent(currentQueueUrl);
  const publicReleaseEnabled = isSchoolPublicReleaseEnabled();
  const statusTabs: Array<{ value: QueueStatusFilter; label: string }> = [
    { value: "for_review", label: "Under review" },
    { value: "flagged", label: "Needs revision" },
    { value: "accepted", label: publicReleaseEnabled ? "Accepted" : "Published" },
    ...(viewer.role === "admin" ? [{ value: "trashed" as const, label: "Trashed" }] : []),
    { value: "all", label: "All active" },
  ];

  return (
    <section className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8">
          <div className="w-full">
            <div className="border-b border-[var(--color-separator)] pb-6">
              <h1 className="text-xl font-extrabold tracking-tight text-[var(--color-text)]">
                All Submissions
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-[var(--color-text-muted)]">
                {viewer.role === "admin"
                  ? publicReleaseEnabled
                    ? "Review submissions, leave field comments, verify public release for accepted completed studies, and approve, flag, or trash records."
                    : "Review submissions, leave field comments, and approve, flag, or trash records."
                  : publicReleaseEnabled
                    ? "Review submissions, leave field comments to escalate decisions to administrators, and verify public release for accepted completed studies."
                    : "Review submissions and leave field comments to escalate decisions to administrators."}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {statusTabs.map((tab) => {
                    const active = tab.value === requestedStatus;
                    const href = tab.value === "for_review"
                      ? query ? `/school/review?q=${encodeURIComponent(query)}` : "/school/review"
                      : `/school/review?status=${tab.value}${query ? `&q=${encodeURIComponent(query)}` : ""}`;
                    return (
                      <Link
                        key={tab.value}
                        href={href}
                        className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? "border-[var(--color-brand)] bg-[var(--color-brand)]/15 text-[var(--color-brand-bright)]"
                            : "border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                        }`}
                      >
                        {tab.label}
                      </Link>
                    );
                  })}
                </div>

                <form method="get" action="/school/review" className="flex items-center gap-2">
                  {requestedStatus !== "for_review" && (
                    <input type="hidden" name="status" value={requestedStatus} />
                  )}
                  <input
                    name="q"
                    defaultValue={query}
                    placeholder="Search title…"
                    aria-label="Search all submissions by title"
                    className="h-8 rounded-md border border-[var(--color-separator-mid)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]"
                  />
                  <button
                    type="submit"
                    className="h-8 rounded-md border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] px-3 text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-brand-bright)]/40"
                  >
                    Search
                  </button>
                </form>
              </div>
            </div>

            {listResult.error ? (
              <div
                role="alert"
                className="mt-6 rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface-alt)] p-6 text-sm text-[var(--color-text-muted)]"
              >
                {listResult.error.message}
              </div>
            ) : items.length === 0 ? (
              <div className="mt-6 rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface-alt)]/50 p-10 text-center text-sm text-[var(--color-text-muted)]">
                No submissions match this filter.
              </div>
            ) : (
              <div className="mt-6 divide-y divide-[var(--color-separator)] rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-bold text-[var(--color-text)]">
                        {item.title}
                      </h2>
                      <p className="mt-1 truncate text-xs text-[var(--color-text-muted)]">
                        {item.authors.length > 0 ? item.authors.join(" • ") : "Unknown author"} ·{" "}
                        {item.department} · {item.studyType === "capstone" ? "Capstone" : "Thesis"} ·{" "}
                        Submitted {formatDate(item.submittedAt)} · {item.commentCount} comment
                        {item.commentCount === 1 ? "" : "s"}
                      </p>
                      {item.publicReleased !== undefined && <p className="mt-1 text-xs"><StudyProgressLabel progress={item.projectProgress} publicReleased={item.publicReleased} showAccess={item.reviewStatus === "accepted"} /></p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={item.reviewStatus} quietSettled publicReleaseEnabled={item.publicReleased !== undefined} />
                      <Link
                        href={`/school/review/${item.id}?returnTo=${encodedReturnTo}`}
                        className="inline-flex h-8 items-center rounded-md border border-[var(--color-brand-bright)]/40 bg-[var(--color-brand-bright)]/10 px-3 text-xs font-semibold text-[var(--color-brand-bright)] hover:border-[var(--color-brand-bright)]/70"
                      >
                        Review
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
      </section>
  );
}
