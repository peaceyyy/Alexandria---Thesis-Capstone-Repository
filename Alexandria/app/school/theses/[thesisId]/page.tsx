import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { getSchoolThesisById } from "@/lib/services/school-thesis-detail";
import { getSafeReturnHref } from "@/lib/navigation/return-href";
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
  const id = Number(thesisId);

  if (!Number.isSafeInteger(id) || id < 1) {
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
      <main className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] px-6 text-center text-sm text-[var(--color-text-muted)]">
        Thesis details could not be loaded. Please try again.
      </main>
    );
  }

  if (!thesisResult.data) {
    notFound();
  }

  const thesis = thesisResult.data;
  const returnHref = getSafeReturnHref(query.returnTo) ?? "/home";

  return (
    <ThesisDetailView
      thesis={thesis}
      role={userResult.data?.role ?? null}
      profileName={userResult.data?.profile_name}
      returnHref={returnHref}
      isOwnSubmission={Boolean(userResult.data?.id) && thesis.submittedByUserId === userResult.data?.id}
      availableSections={{ lessonsLearned: false, relatedTheses: false }}
    />
  );
}
