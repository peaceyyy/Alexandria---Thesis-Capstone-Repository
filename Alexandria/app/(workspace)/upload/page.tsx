import { redirect } from "next/navigation";
import { ThesisUploadWizard } from "@/components/upload/thesis-upload-wizard";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  if (await isSchoolThesisUploadEnabled()) {
    redirect("/school/upload");
  }

  return <ThesisUploadWizard mode="supabase" />;
}
