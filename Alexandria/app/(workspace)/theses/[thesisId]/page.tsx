import { getCurrentUser } from "@/lib/services/auth-service";
import { getThesisById } from "@/lib/services/thesis-service";
import { getSafeReturnHref } from "@/lib/navigation/return-href";
import { parseThesisIdParam } from "@/lib/navigation/thesis-slug";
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
  const id = parseThesisIdParam(thesisId);

  if (id === null) {
    return (
      <div className="flex min-h-svh items-center justify-center text-[var(--color-text)]">
        Thesis not found
      </div>
    );
  }

  const [userResult, thesisResult] = await Promise.all([
    getCurrentUser(),
    getThesisById(id),
  ]);

  if (thesisResult.error || !thesisResult.data) {
    return (
      <div className="flex min-h-svh items-center justify-center text-[var(--color-text)]">
        Thesis not found
      </div>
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
      returnHref={returnHref}
      isMySubmissionView={isMySubmissionView}
      isOwnSubmission={isOwnSubmission}
    />
  );
}
