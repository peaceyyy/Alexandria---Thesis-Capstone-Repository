import { getCurrentUser } from "@/lib/services/auth-service";
import { getThesisById } from "@/lib/services/thesis-service";
import { getSafeReturnHref } from "@/lib/navigation/return-href";
import { ThesisDetailView } from "@/components/layout/thesis-detail-view";

export default async function ThesisDetails({
  params,
  searchParams,
}: {
  params: Promise<{ thesisId: string }>;
  searchParams: Promise<{ mine?: string | string[]; returnTo?: string | string[] }>;
}) {
  const { thesisId } = await params;
  const query = await searchParams;
  const id = Number(thesisId);

  if (!Number.isInteger(id) || id <= 0) {
    return (
      <main className="h-screen bg-[var(--color-bg)] text-[var(--color-text)] flex items-center justify-center">
        Thesis not found
      </main>
    );
  }

  const [userResult, thesisResult] = await Promise.all([
    getCurrentUser(),
    getThesisById(id),
  ]);

  const role = userResult.data?.role ?? null;

  if (thesisResult.error || !thesisResult.data) {
    return (
      <main className="h-screen bg-[var(--color-bg)] text-[var(--color-text)] flex items-center justify-center">
        Thesis not found
      </main>
    );
  }

  const thesis = thesisResult.data;
  const legacyMineView = (Array.isArray(query.mine) ? query.mine[0] : query.mine) === "1";
  const returnHref = getSafeReturnHref(query.returnTo) ?? (legacyMineView ? "/home?mine=1" : "/home");
  const isMySubmissionView = new URL(returnHref, "https://alexandria.local").searchParams.get("mine") === "1";
  const isOwnSubmission = thesis.submittedByUserId === userResult.data?.id;

  return (
    <ThesisDetailView
      thesis={thesis}
      role={role}
      profileName={userResult.data?.profile_name}
      returnHref={returnHref}
      isMySubmissionView={isMySubmissionView}
      isOwnSubmission={isOwnSubmission}
    />
  );
}
