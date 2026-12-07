import { redirect } from "next/navigation";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

/** The review queue lives on the school review route during staging, or dashboard status filter. */
export default async function AdminReviewIndexPage() {
  if (await isSchoolThesisUploadEnabled()) {
    redirect("/school/review");
  }
  redirect("/admin/dashboard?status=for_review");
}
