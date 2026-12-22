import { AdminDataState } from "@/app/(workspace)/admin/_components/admin-data-state";
import { getCurrentUser } from "@/lib/services/auth-service";
import { getReviewSubmission } from "@/lib/services/review-service";
import { ReviewDetailClient } from "./review-detail-client";

function parseSubmissionId(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function resolveReviewBackTarget(value: string | string[] | undefined): {
  href: string;
  label: string;
} {
  const fallback = { href: "/admin/dashboard?status=for_review", label: "Back to dashboard" };
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate, "https://alexandria.local");
  } catch {
    return fallback;
  }

  if (parsed.origin !== "https://alexandria.local") {
    return fallback;
  }

  if (parsed.pathname === "/admin/dashboard") {
    return { href: `${parsed.pathname}${parsed.search}`, label: "Back to dashboard" };
  }
  if (parsed.pathname === "/admin/review" || parsed.pathname === "/school/review") {
    return { href: `${parsed.pathname}${parsed.search}`, label: "Back to queue" };
  }

  return fallback;
}

export default async function ReviewDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const [resolvedParams, query] = await Promise.all([params, searchParams]);
  const backTarget = resolveReviewBackTarget(query.returnTo);
  const submissionId = parseSubmissionId(resolvedParams.id);

  if (!submissionId) {
    return (
      <div className="flex flex-col gap-6 p-8">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Review Submission</h1>
        <AdminDataState
          title="Submission unavailable"
          message="A valid submission id is required."
        />
      </div>
    );
  }

  const [viewerResult, submissionResult] = await Promise.all([
    getCurrentUser(),
    getReviewSubmission(submissionId),
  ]);

  const viewer = viewerResult.data;
  const submission = submissionResult.data;
  const viewerCanReview =
    viewer?.role === "admin" || viewer?.role === "moderator";

  if (
    viewerResult.error
    || !viewer
    || submissionResult.error
    || !submission
    || !viewerCanReview
  ) {
    return (
      <div className="flex flex-col gap-6 p-8">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Review Submission</h1>
        <AdminDataState
          title="Submission unavailable"
          message={
            viewerResult.error?.message
            ?? submissionResult.error?.message
            ?? "The submission could not be loaded for review."
          }
        />
      </div>
    );
  }

  return (
    <ReviewDetailClient
      initialSubmission={submission}
      viewerRole={viewer.role as "admin" | "moderator"}
      viewerId={viewer.id}
      backHref={backTarget.href}
      backLabel={backTarget.label}
    />
  );
}
