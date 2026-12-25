import "server-only";

import { getThesisAccess } from "../auth/thesis-access";
import type { ProjectProgress } from "../domain/progress-policy";
import { getCurrentUser } from "./auth-service";
import { err, makeError, ok } from "./result";
import { truncateAbstractPreview } from "./abstract-preview";
import { getSchoolTableIdentifier, isSchoolPublicReleaseEnabled } from "./school-postgres-config";
import { getSchoolPool } from "./school-thesis-browse";
import type {
  ReviewStatus,
  ServiceResult,
  StudyType,
  ThesisAuthor,
  ThesisDetail,
} from "./types";

type SchoolDetailRow = {
  id: number;
  title: string;
  abstract: string;
  department: string;
  year: number;
  research_area: string | null;
  study_type: StudyType;
  review_status: ReviewStatus;
  project_progress: ProjectProgress | null;
  proposal_approved_on: string | null;
  completed_on?: string | null;
  conference_presented_on?: string | null;
  public_released_at?: string | null;
  public_released_by?: string | null;
  publication_date: string | null;
  publication_link: string | null;
  deployment_link: string | null;
  conference: string | null;
  recommendations: string | null;
  lessons_learned: string | null;
  submitted_by_user_id: string | null;
  has_primary_file: boolean;
  thesis_authors: ThesisAuthor[] | null;
  thesis_tags: { tag: string }[] | null;
};

export type SchoolThesisFileTarget = {
  thesis: {
    id: number;
    title: string;
    review_status: string;
    project_progress: string | null;
    public_released_at?: string | null;
    public_released_by?: string | null;
    submitted_by_user_id: string | null;
  };
  file: {
    storage_key: string;
    content_type: string;
    byte_size: number;
  } | null;
};

function sanitizeDbErrorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    && /^[A-Z0-9_]{1,32}$/.test(error.code)
    ? error.code
    : undefined;
}

/**
 * Load one school-backed thesis detail record using the same access policy as Supabase.
 * Missing or inactive profiles fall back to guest scope; profile_links is never consulted.
 */
export async function getSchoolThesisById(
  id: number,
): Promise<ServiceResult<ThesisDetail>> {
  if (!Number.isSafeInteger(id) || id < 1) {
    return err(makeError("NOT_FOUND", "Thesis not found."));
  }

  try {
    const viewerResult = await getCurrentUser();
    const viewer = viewerResult.error ? null : viewerResult.data;
    const sql = getSchoolPool();
    const publicReleaseEnabled = isSchoolPublicReleaseEnabled();

    const [result] = await sql<{ detail: SchoolDetailRow | null }[]>`
      SELECT (
        SELECT to_jsonb(row_data)
        FROM (
          SELECT
            t.id,
            t.title,
            t.abstract,
            t.department,
            t.year,
            t.research_area,
            t.study_type,
            t.review_status,
            t.project_progress,
            ${publicReleaseEnabled ? sql`
              t.completed_on::text AS completed_on,
              t.conference_presented_on::text AS conference_presented_on,
              t.public_released_at::text AS public_released_at,
              t.public_released_by,
            ` : sql``}
            t.proposal_approved_on::text AS proposal_approved_on,
            t.publication_date::text AS publication_date,
            t.publication_link,
            t.deployment_link,
            t.conference,
            t.recommendations,
            t.lessons_learned,
            t.submitted_by_user_id,
            EXISTS (
              SELECT 1
              FROM ${sql(getSchoolTableIdentifier("thesis_files"))} AS tf
              WHERE tf.thesis_id = t.id
                AND tf.is_primary = true
                AND tf.content_type = 'application/pdf'
            ) AS has_primary_file,
            (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', a.id,
                  'user_id', a.user_id,
                  'display_name', a.display_name,
                  'contribution_role', a.contribution_role,
                  'sort_order', a.sort_order
                )
                ORDER BY CASE WHEN a.contribution_role = 'author' THEN 0 ELSE 1 END, a.sort_order NULLS LAST, a.id
              )
              FROM ${sql(getSchoolTableIdentifier("thesis_authors"))} AS a
              WHERE a.thesis_id = t.id
            ) AS thesis_authors,
            (
              SELECT jsonb_agg(jsonb_build_object('tag', tag.tag) ORDER BY tag.id)
              FROM ${sql(getSchoolTableIdentifier("thesis_tags"))} AS tag
              WHERE tag.thesis_id = t.id
            ) AS thesis_tags
          FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
          WHERE t.id = ${id}
        ) AS row_data
      ) AS detail
    `;

    const row = result?.detail ?? null;
    if (!row) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }

    if (
      !Number.isSafeInteger(row.id)
      || row.thesis_authors?.some((author) => !Number.isSafeInteger(author.id))
    ) {
      throw new Error("The DCISM detail result exceeds the supported numeric range.");
    }

    const access = getThesisAccess(row, viewer, publicReleaseEnabled);
    if (!access.canReadDetail) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }

    const hasPrimaryFile = Boolean(row.has_primary_file);
    const detail: ThesisDetail = {
      id: row.id,
      title: row.title,
      year: row.year,
      abstract: row.abstract ?? "",
      abstract_preview: truncateAbstractPreview(row.abstract),
      department: row.department,
      study_type: row.study_type,
      project_progress: row.project_progress,
      proposal_approved_on: row.proposal_approved_on ?? null,
      ...(publicReleaseEnabled ? {
        completed_on: row.completed_on ?? null,
        conference_presented_on: row.conference_presented_on ?? null,
        publicReleased: access.isPublicRecord,
      } : {}),
      research_area: row.research_area ?? null,
      publication_date: row.publication_date ?? null,
      publication_link: row.publication_link ?? null,
      deployment_link: row.deployment_link ?? null,
      conference: row.conference ?? null,
      recommendations: row.recommendations ?? null,
      lessons_learned: row.lessons_learned ?? null,
      reviewStatus: row.review_status,
      submittedByUserId: row.submitted_by_user_id,
      authors: row.thesis_authors ?? [],
      tags: (row.thesis_tags ?? []).map((t) => t.tag),
      file_access: {
        has_primary_file: hasPrimaryFile,
        preview_path: hasPrimaryFile && access.canPreviewPdf ? `/api/school/theses/${row.id}/file` : null,
        download_path: hasPrimaryFile && access.canDownloadPdf ? `/api/school/theses/${row.id}/file?download=1` : null,
        download_requires_auth: !access.isPublicRecord,
      },
      related_theses: [],
      teaser_thumbnail: null,
    };

    return ok(detail);
  } catch (error) {
    console.error("[school-thesis-detail] DCISM Postgres query failed", {
      thesisId: id,
      code: sanitizeDbErrorCode(error),
    });
    return err(makeError("DATABASE_ERROR", "Thesis details could not be loaded."));
  }
}

/**
 * Load the school thesis access fields and primary PDF metadata from the same school record.
 * Never returns internal storage keys outside server-side file delivery.
 */
export async function getSchoolThesisFileTarget(
  id: number,
): Promise<ServiceResult<SchoolThesisFileTarget | null>> {
  if (!Number.isSafeInteger(id) || id < 1) {
    return ok(null);
  }

  try {
    const sql = getSchoolPool();
    const publicReleaseEnabled = isSchoolPublicReleaseEnabled();
    const [row] = await sql<{
      id: number | string;
      title: string;
      review_status: string;
      project_progress: string | null;
      public_released_at?: string | null;
      public_released_by?: string | null;
      submitted_by_user_id: string | null;
      storage_key: string | null;
      content_type: string | null;
      byte_size: number | string | null;
    }[]>`
      SELECT
        t.id,
        t.title,
        t.review_status,
        t.project_progress,
        ${publicReleaseEnabled ? sql`t.public_released_at::text AS public_released_at, t.public_released_by,` : sql``}
        t.submitted_by_user_id,
        tf.storage_key,
        tf.content_type,
        tf.byte_size
      FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
      LEFT JOIN ${sql(getSchoolTableIdentifier("thesis_files"))} AS tf
        ON tf.thesis_id = t.id
        AND tf.is_primary = true
      WHERE t.id = ${id}
      LIMIT 1
    `;

    if (!row) {
      return ok(null);
    }

    const numericId = Number(row.id);
    if (!Number.isSafeInteger(numericId)) {
      throw new Error("The DCISM file target ID exceeds the supported numeric range.");
    }

    let file: SchoolThesisFileTarget["file"] = null;
    if (row.storage_key !== null && row.content_type !== null && row.byte_size !== null) {
      const numericSize = Number(row.byte_size);
      if (!Number.isSafeInteger(numericSize) || numericSize < 1) {
        throw new Error("The DCISM file byte size is outside the supported numeric range.");
      }
      file = {
        storage_key: row.storage_key,
        content_type: row.content_type,
        byte_size: numericSize,
      };
    }

    return ok({
      thesis: {
        id: numericId,
        title: row.title,
        review_status: row.review_status,
        project_progress: row.project_progress,
        ...(publicReleaseEnabled ? {
          public_released_at: row.public_released_at ?? null,
          public_released_by: row.public_released_by ?? null,
        } : {}),
        submitted_by_user_id: row.submitted_by_user_id,
      },
      file,
    });
  } catch (error) {
    console.error("[school-thesis-file] DCISM Postgres query failed", {
      thesisId: id,
      code: sanitizeDbErrorCode(error),
    });
    return err(makeError("DATABASE_ERROR", "The thesis PDF could not be opened."));
  }
}
