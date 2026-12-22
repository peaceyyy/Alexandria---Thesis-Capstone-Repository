import type { AdminActivityItem, ReviewAuditEventType } from "./types";

export type SchoolAdminAuditRow = {
  id: number | string;
  thesis_id: number | string;
  thesis_title: string | null;
  changed_by_user_id: string;
  event: string;
  change_description: string | null;
  occurred_at: string;
};

const VALID_AUDIT_EVENTS: readonly ReviewAuditEventType[] = [
  "submitted",
  "comment_added",
  "comment_addressed",
  "status_changed",
  "public_released",
  "public_withdrawn",
  "metadata_edited",
  "pdf_replaced",
  "resubmitted",
];

function isReviewAuditEvent(value: string): value is ReviewAuditEventType {
  return (VALID_AUDIT_EVENTS as readonly string[]).includes(value);
}

/**
 * Maps raw DCISM Postgres thesis_audits rows and hydrated actor names into AdminActivityItem DTOs.
 */
export function mapSchoolAuditsToActivityItems(
  rows: SchoolAdminAuditRow[],
  userNames: Map<string, string>,
): AdminActivityItem[] {
  const items: AdminActivityItem[] = [];

  for (const row of rows) {
    const id = Number(row.id);
    const thesisId = Number(row.thesis_id);
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(thesisId) || thesisId < 1) {
      continue;
    }

    items.push({
      id,
      thesisId,
      thesisTitle: row.thesis_title?.trim() || "Untitled thesis",
      actorName: userNames.get(row.changed_by_user_id)?.trim() || "Unknown user",
      event: isReviewAuditEvent(row.event) ? row.event : "status_changed",
      description: row.change_description?.trim() || "Thesis activity recorded.",
      occurredAt: row.occurred_at,
    });
  }

  return items;
}
