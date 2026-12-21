import { AdminActivityView } from "@/app/(workspace)/admin/_components/admin-activity-view";
import { AdminDataState } from "@/app/(workspace)/admin/_components/admin-data-state";
import { listAdminActivity } from "@/lib/services/admin-activity-service";
import { listSchoolAdminActivity } from "@/lib/services/school-admin-activity-service";
import { isSchoolThesisUploadEnabled } from "@/lib/services/school-thesis-upload-config";

export const dynamic = "force-dynamic";

const ADMIN_ACTIVITY_PAGE_SIZE = 20;

function firstValue(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function parsePage(value?: string | string[]) {
  const page = Number(firstValue(value));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const params = await searchParams;
  const schoolUploadEnabled = await isSchoolThesisUploadEnabled();
  const activityParams = {
    page: parsePage(params.page),
    limit: ADMIN_ACTIVITY_PAGE_SIZE,
  };
  const result = schoolUploadEnabled
    ? await listSchoolAdminActivity(activityParams)
    : await listAdminActivity(activityParams);

  if (result.error || !result.data || !result.meta) {
    return (
      <div className="flex flex-col gap-6 p-8">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Activity</h1>
        <AdminDataState
          title="Activity unavailable"
          message={result.error?.message ?? "The activity history could not be loaded."}
        />
      </div>
    );
  }

  return (
    <AdminActivityView
      items={result.data}
      pagination={result.meta}
      reviewBasePath={schoolUploadEnabled ? "/school/review" : "/admin/review"}
    />
  );
}
