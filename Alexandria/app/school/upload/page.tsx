import { notFound, redirect } from "next/navigation";
import { ThesisUploadWizard } from "@/components/upload/thesis-upload-wizard";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";
import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";

export const dynamic = "force-dynamic";

export default async function SchoolUploadPage() {
  if (!(await isSchoolThesisUploadEnabled())) {
    notFound();
  }

  const userResult = await getCurrentUser();
  if (userResult.error || !userResult.data) {
    redirect("/login");
  }

  const publicReleaseEnabled = isSchoolPublicReleaseEnabled();
  return (
    <ThesisUploadWizard
      mode="school"
      publicReleaseEnabled={publicReleaseEnabled}
      autoAcceptSubmission={publicReleaseEnabled && userResult.data.role === "admin"}
    />
  );
}
