import { notFound, redirect } from "next/navigation";
import { ThesisUploadWizard } from "@/components/upload/thesis-upload-wizard";
import { getCurrentUser } from "@/lib/services/auth-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

export default async function SchoolUploadPage() {
  if (!(await isSchoolThesisUploadEnabled())) {
    notFound();
  }

  const userResult = await getCurrentUser();
  if (userResult.error || !userResult.data) {
    redirect("/login");
  }

  return <ThesisUploadWizard mode="school" />;
}
