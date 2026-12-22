import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getCurrentUser } from "@/lib/services/auth-service";
import { listOwnSubmissions } from "@/lib/services/review-service";
import { countFlaggedSchoolSubmissions } from "@/lib/services/school-submission-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";

export default async function WorkspaceLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [userResult, isSchoolUploadEnabled, isSchoolBrowseEnabled] = await Promise.all([
    getCurrentUser(),
    isSchoolThesisUploadEnabled(),
    isSchoolThesisBrowseEnabled(),
  ]);
  const user = userResult.data;

  let flaggedSubmissionCount = 0;
  if (user) {
    if (isSchoolUploadEnabled) {
      const flaggedResult = await countFlaggedSchoolSubmissions();
      flaggedSubmissionCount = flaggedResult.data ?? 0;
    } else {
      const flaggedResult = await listOwnSubmissions({ status: "flagged" });
      flaggedSubmissionCount = flaggedResult.data?.length ?? 0;
    }
  }

  return (
    <WorkspaceShell
      role={user?.role ?? null}
      profileName={user?.profile_name ?? null}
      isSchoolUploadEnabled={isSchoolUploadEnabled}
      publicReleaseEnabled={isSchoolBrowseEnabled && isSchoolPublicReleaseEnabled()}
      flaggedSubmissionCount={flaggedSubmissionCount}
    >
      {children}
    </WorkspaceShell>
  );
}
