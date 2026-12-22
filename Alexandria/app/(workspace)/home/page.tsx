import { Suspense } from "react";
import { redirect } from "next/navigation";
import ThesesBrowser, {
  type BrowseThesisItem,
} from "@/components/layout/theses-browser";
import { getCurrentUser } from "@/lib/services/auth-service";
import { listOwnSubmissions } from "@/lib/services/review-service";
import { getTheses } from "@/lib/services/thesis-service";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";
import type { MySubmissionListItem } from "@/lib/services/types";
import { SubmissionBanner } from "@/components/layout/submission-banner";

import { publicThesisSearchSchema } from "@/lib/services/search-parsers";

function mapOwnSubmission(item: MySubmissionListItem): BrowseThesisItem {
  return {
    id: item.id,
    title: item.title,
    year: item.year,
    abstract_preview: item.abstractPreview.slice(0, 400),
    research_area: item.researchArea,
    department: item.department,
    study_type: item.studyType,
    authors: item.authors.map((display_name, index) => ({
      id: index + 1,
      user_id: null,
      display_name,
      contribution_role: "author",
      sort_order: index,
    })),
    tags: [],
    reviewStatus: item.reviewStatus,
    flaggedCommentCount: item.flaggedCommentCount,
  };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const params = await searchParams;
  const parsed = publicThesisSearchSchema.parse(params);
  
  const [userResult, isSchoolUploadEnabled, isSchoolBrowseEnabled] = await Promise.all([
    getCurrentUser(),
    isSchoolThesisUploadEnabled(),
    isSchoolThesisBrowseEnabled(),
  ]);
  const user = userResult.data;
  const requestedOwnSubmissions = parsed.mine === "1";
  if (requestedOwnSubmissions && isSchoolUploadEnabled) {
    redirect("/school/submissions");
  }
  const showOwnSubmissions = requestedOwnSubmissions && Boolean(user);
  const isSchoolBrowse = !showOwnSubmissions && isSchoolBrowseEnabled;

  const [researchResult, ownSubmissionsResult] = await Promise.all([
    showOwnSubmissions
      ? Promise.resolve(null)
      : getTheses({
          page: parsed.page,
          limit: 20,
          q: parsed.q,
          year_from: parsed.from,
          year_to: parsed.to,
          department: parsed.department,
          research_area: parsed.area,
          study_type: parsed.type,
          tag: parsed.tag,
        }),
    showOwnSubmissions
      ? listOwnSubmissions({ q: parsed.q, status: parsed.status ?? "all" })
      : Promise.resolve(null),
  ]);

  const items: BrowseThesisItem[] = showOwnSubmissions
    ? (ownSubmissionsResult?.data ?? []).map(mapOwnSubmission)
    : researchResult?.data ?? [];
  const pagination = researchResult && !researchResult.error ? researchResult.meta ?? null : null;
  const activeError = (showOwnSubmissions ? ownSubmissionsResult : researchResult)?.error;
  const loadError = activeError
    ? activeError.code === "VALIDATION_FAILED"
      ? activeError.message
      : "Research results could not be loaded. Please try again."
    : null;

  return (
    <>
      <Suspense fallback={null}>
        <SubmissionBanner />
      </Suspense>
      <ThesesBrowser
        items={items}
        pagination={pagination}
        loadError={loadError}
        isMySubmissions={showOwnSubmissions}
        isSchoolBrowse={isSchoolBrowse}
        publicReleaseEnabled={isSchoolBrowse && isSchoolPublicReleaseEnabled()}
      />
    </>
  );
}
