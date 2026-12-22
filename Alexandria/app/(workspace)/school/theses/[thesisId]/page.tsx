import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SubmissionBanner } from "@/components/layout/submission-banner";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { getSchoolThesisById } from "@/lib/services/school-thesis-detail";
import { getSafeReturnHref } from "@/lib/navigation/return-href";
import { parseThesisIdParam } from "@/lib/navigation/thesis-slug";
import { ThesisDetailView } from "@/components/layout/thesis-detail-view";

export default async function SchoolThesisDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ thesisId: string }>;
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  if (!(await isSchoolThesisBrowseEnabled())) {
    notFound();
  }

  const { thesisId } = await params;
  const query = await searchParams;
  const id = parseThesisIdParam(thesisId);

  if (id === null) {
    notFound();
  }

  const [userResult, thesisResult] = await Promise.all([
    getCurrentUser(),
    getSchoolThesisById(id),
  ]);

  if (thesisResult.error) {
    if (thesisResult.error.code === "NOT_FOUND") {
      notFound();
    }
    return (
      <div className="flex min-h-svh items-center justify-center px-6 text-center text-sm text-[var(--color-text-muted)]">
        Thesis details could not be loaded. Please try again.
      </div>
    );
  }

  if (!thesisResult.data) {
    notFound();
  }

  const thesis = thesisResult.data;
  const returnHref = getSafeReturnHref(query.returnTo) ?? "/home";

  return (
    <>
      <Suspense fallback={null}>
        <SubmissionBanner />
      </Suspense>
      <ThesisDetailView
        thesis={thesis}
        returnHref={returnHref}
        isOwnSubmission={Boolean(userResult.data?.id) && thesis.submittedByUserId === userResult.data?.id}
        availableSections={{ lessonsLearned: true, relatedTheses: false }}
      />
    </>
  );
}
