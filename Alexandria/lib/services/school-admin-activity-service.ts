"use server";

import { requireRole } from "./_guards";
import { err, makeError, normalizeServiceError, ok } from "./result";
import {
  mapSchoolAuditsToActivityItems,
  type SchoolAdminAuditRow,
} from "./school-admin-audit-helpers";
import { getSchoolTableIdentifier } from "./school-postgres-config";
import { getSchoolWritePool, isSchoolThesisUploadEnabled } from "./school-thesis-upload-config";
import { loadSupabaseUserNames } from "./school-user-names";
import type {
  AdminActivityItem,
  AdminActivityListParams,
  ServiceResult,
} from "./types";

const ADMIN_ACTIVITY_PAGE_SIZE = 20;
const MAX_ACTIVITY_PAGE_SIZE = 100;

type SchoolActivityPageRow = {
  total_count: string | number | null;
  items: SchoolAdminAuditRow[] | null;
};

function normalizedPage(value?: number) {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : 1;
}

function normalizedLimit(value?: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return ADMIN_ACTIVITY_PAGE_SIZE;
  }

  return Math.min(value, MAX_ACTIVITY_PAGE_SIZE);
}

/**
 * Loads paginated thesis audit activity for staff from DCISM Postgres, hiding trashed theses from moderators.
 */
export async function listSchoolAdminActivity(
  params: AdminActivityListParams = {},
): Promise<ServiceResult<AdminActivityItem[]>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School activity history is not enabled."));
    }

    const viewer = await requireRole(["admin", "moderator"]);
    const includeTrashed = viewer.role === "admin";
    const page = normalizedPage(params.page);
    const limit = normalizedLimit(params.limit);
    const offset = (page - 1) * limit;
    const sql = getSchoolWritePool();

    const [row] = await sql<SchoolActivityPageRow[]>`
      WITH filtered AS (
        SELECT
          a.id,
          a.thesis_id,
          t.title AS thesis_title,
          a.changed_by_user_id,
          a.event,
          a.change_description,
          a.updated_at,
          to_char(a.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS occurred_at
        FROM ${sql(getSchoolTableIdentifier("thesis_audits"))} AS a
        JOIN ${sql(getSchoolTableIdentifier("theses"))} AS t ON t.id = a.thesis_id
        ${includeTrashed ? sql`` : sql`WHERE t.review_status <> 'trashed'`}
      ),
      paged AS (
        SELECT
          id,
          thesis_id,
          thesis_title,
          changed_by_user_id,
          event,
          change_description,
          updated_at,
          occurred_at
        FROM filtered
        ORDER BY updated_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      )
      SELECT
        (SELECT count(*)::text FROM filtered) AS total_count,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', paged.id,
                'thesis_id', paged.thesis_id,
                'thesis_title', paged.thesis_title,
                'changed_by_user_id', paged.changed_by_user_id,
                'event', paged.event,
                'change_description', paged.change_description,
                'occurred_at', paged.occurred_at
              )
              ORDER BY paged.updated_at DESC, paged.id DESC
            )
            FROM paged
          ),
          '[]'::jsonb
        ) AS items
    `;

    if (!row) {
      return err(
        makeError("INVALID_RESPONSE", "The activity history returned an unexpected response."),
      );
    }

    const rawItems = Array.isArray(row.items) ? row.items : [];
    const userNames = await loadSupabaseUserNames(
      rawItems.map((audit) => audit.changed_by_user_id),
    );
    const totalCount = Number(row.total_count ?? 0) || 0;

    return ok(mapSchoolAuditsToActivityItems(rawItems, userNames), {
      page,
      limit,
      total_count: totalCount,
    });
  } catch (error) {
    return err(
      normalizeServiceError(error, "The activity history could not be loaded."),
    );
  }
}
