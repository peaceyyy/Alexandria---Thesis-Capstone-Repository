import { isSchoolPublicReleaseEnabled } from "@/lib/services/school-postgres-config";
import { isSchoolThesisBrowseEnabled } from "@/lib/services/school-thesis-browse";
import { DemoWizard } from "../_components/demo-wizard";

export const dynamic = "force-dynamic";

export default async function ThesisDemoPage() {
  const publicReleaseEnabled = isSchoolPublicReleaseEnabled() && (await isSchoolThesisBrowseEnabled());
  return <DemoWizard template="thesis" publicReleaseEnabled={publicReleaseEnabled} />;
}
