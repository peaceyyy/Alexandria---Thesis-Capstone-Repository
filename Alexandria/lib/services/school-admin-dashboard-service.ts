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
  AdminDashboardSnapshot,
  DepartmentResearchCount,
  ServiceResult,
} from "./types";

type SchoolDashboardSnapshotRow = {
  total_research: string | number | null;
  pending_docs: string | number | null;
  research_by_department: Array<{ department: string | null; count: number | string }> | null;
  recent_activity: SchoolAdminAuditRow[] | null;
};

/**
 * Loads the admin dashboard snapshot (metrics, department totals, recent audits) from DCISM Postgres.
 */
export async function getSchoolAdminDashboardSnapshot(): Promise<
  ServiceResult<AdminDashboardSnapshot>
> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School admin dashboard is not enabled."));
    }

    const viewer = await requireRole(["admin", "moderator"]);
    const includeTrashed = viewer.role === "admin";
    const sql = getSchoolWritePool();

    const [row] = await sql<SchoolDashboardSnapshotRow[]>`
      SELECT
        (
          SELECT count(*)::text
          FROM ${sql(getSchoolTableIdentifier("theses"))}
          WHERE review_status <> 'trashed'
        ) AS total_research,
        (
          SELECT count(*)::text
          FROM ${sql(getSchoolTableIdentifier("theses"))}
          WHERE review_status = 'for_review'
        ) AS pending_docs,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'department', dept.department,
                'count', dept.research_count
              )
              ORDER BY dept.research_count DESC, dept.department ASC
            )
            FROM (
              SELECT department, count(*)::integer AS research_count
              FROM ${sql(getSchoolTableIdentifier("theses"))}
              WHERE review_status <> 'trashed'
              GROUP BY department
            ) AS dept
          ),
          '[]'::jsonb
        ) AS research_by_department,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', recent.id,
                'thesis_id', recent.thesis_id,
                'thesis_title', recent.thesis_title,
                'changed_by_user_id', recent.changed_by_user_id,
                'event', recent.event,
                'change_description', recent.change_description,
                'occurred_at', recent.occurred_at
              )
              ORDER BY recent.updated_at DESC, recent.id DESC
            )
            FROM (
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
              ORDER BY a.updated_at DESC, a.id DESC
              LIMIT 5
            ) AS recent
          ),
          '[]'::jsonb
        ) AS recent_activity
    `;

    if (!row) {
      return err(
        makeError("INVALID_RESPONSE", "The admin dashboard returned an unexpected response."),
      );
    }

    const auditRows = Array.isArray(row.recent_activity) ? row.recent_activity : [];
    const userNames = await loadSupabaseUserNames(
      auditRows.map((audit) => audit.changed_by_user_id),
    );

    const departments: DepartmentResearchCount[] = (
      Array.isArray(row.research_by_department) ? row.research_by_department : []
    )
      .map((entry) => {
        const department = typeof entry.department === "string" ? entry.department.trim() : "";
        if (!department) return null;
        return {
          department,
          count: Number(entry.count) || 0,
        };
      })
      .filter((entry): entry is DepartmentResearchCount => entry !== null);

    return ok({
      viewer: {
        profile_name: viewer.profile_name,
      },
      metrics: {
        total_research: Number(row.total_research ?? 0) || 0,
        pending_docs: Number(row.pending_docs ?? 0) || 0,
      },
      recent_uploads: [],
      recent_activity: mapSchoolAuditsToActivityItems(auditRows, userNames),
      research_by_department: departments,
    });
  } catch (error) {
    return err(
      normalizeServiceError(error, "The admin dashboard could not be loaded."),
    );
  }
}
