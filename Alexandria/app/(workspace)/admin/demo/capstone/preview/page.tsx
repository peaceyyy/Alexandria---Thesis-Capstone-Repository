import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { DemoPreviewClient } from "../../_components/demo-preview-client";

export const dynamic = "force-dynamic";

export default async function CapstoneDemoPreviewPage() {
  const publicReleaseEnabled = isSchoolPublicReleaseEnabled() && (await isSchoolThesisBrowseEnabled());
  return <DemoPreviewClient template="capstone" publicReleaseEnabled={publicReleaseEnabled} />;
}
