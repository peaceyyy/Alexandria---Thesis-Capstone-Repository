"use server";

import type postgres from "postgres";
import { isDepartment } from "../domain/departments";
import { parseLessonEntries, serializeLessonEntries } from "../domain/lessons";
import { getProgressRequirementErrors, isProjectProgress } from "../domain/progress-policy";
import { isSerializedResearchAreaIds } from "../domain/research-areas";
import { THESIS_PDF_MIME_TYPE, validateThesisPdf } from "../upload/file-validation";
import { getCurrentCalendarDate, isValidCalendarDate, isValidHttpUrl } from "../upload/submission-validation";
import { requireSession } from "./_guards";
import { err, makeError, normalizeServiceError, ok } from "./result";
import { getSchoolTableIdentifier, isSchoolPublicReleaseEnabled } from "./school-postgres-config";
import { getSchoolWritePool, isSchoolThesisUploadEnabled } from "./school-thesis-upload-config";
import {
  removePromotedSchoolPdf,
  SchoolPdfError,
  stageAndPromoteSchoolPdf,
  type PromotedSchoolPdf,
} from "./school-thesis-files";
import type { ReviewStatus, ServiceResult, StudyType, SubmitThesisInput } from "./types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SchoolSubmissionListItem = {
  id: number;
  title: string;
  authors: string[];
  department: string;
  studyType: StudyType;
  projectProgress: "in_progress" | "completed" | null;
  publicReleased?: boolean;
  reviewStatus: ReviewStatus;
  year: number;
  hasPrimaryPdf: boolean;
  flaggedCommentCount: number;
  createdAt: string;
};

class DuplicateRequestConflictError extends Error {
  constructor() {
    super("Duplicate submission request ID.");
    this.name = "DuplicateRequestConflictError";
  }
}

function sanitizeDbErrorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    && /^[A-Z0-9_]{1,32}$/.test(error.code)
    ? error.code
    : undefined;
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type CommittedSubmissionRow = {
  id: number | string;
  review_status: ReviewStatus;
  storage_key: string | null;
};

async function findSubmissionByRequestId(
  sql: ReturnType<typeof postgres>,
  userId: string,
  requestId: string,
): Promise<CommittedSubmissionRow | null> {
  const [row] = await sql<CommittedSubmissionRow[]>`
    SELECT
      t.id,
      t.review_status,
      tf.storage_key
    FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
    LEFT JOIN ${sql(getSchoolTableIdentifier("thesis_files"))} AS tf
      ON tf.thesis_id = t.id
      AND tf.is_primary = true
    WHERE t.submitted_by_user_id = ${userId}
      AND t.request_id = ${requestId}
    LIMIT 1
  `;
  return row ?? null;
}

/**
 * Submit a school thesis record and optional/required PDF in one consistent transaction.
 * Uses only the scoped DCISM write pool and DCISM_THESIS_PDF_DIR (never Supabase DB/Storage).
 */
export async function submitSchoolThesis(
  submissionPacket: FormData,
): Promise<ServiceResult<{ id: number; reviewStatus: ReviewStatus }>> {
  let promotedPdf: PromotedSchoolPdf | null = null;
  let requestId = "";

  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School submissions are not enabled."));
    }

    const user = await requireSession();

    const serializedPayload = submissionPacket.get("payload");
    const rawRequestId = submissionPacket.get("request_id");
    const file = submissionPacket.get("file");
    const teaser = submissionPacket.get("teaser");

    if (typeof rawRequestId !== "string" || !UUID_PATTERN.test(rawRequestId.trim())) {
      return err(makeError("VALIDATION_FAILED", "A valid submission request identifier is required."));
    }
    requestId = rawRequestId.trim().toLowerCase();

    if (typeof serializedPayload !== "string") {
      return err(makeError("VALIDATION_FAILED", "Submission metadata is required"));
    }

    if (teaser !== null) {
      return err(makeError("VALIDATION_FAILED", "Teaser images are not supported on school uploads yet."));
    }

    if (file !== null && !(file instanceof File)) {
      return err(makeError("VALIDATION_FAILED", "The uploaded thesis PDF is invalid."));
    }

    if (file instanceof File) {
      const fileValidationError = await validateThesisPdf(file);
      if (fileValidationError) {
        return err(makeError("VALIDATION_FAILED", fileValidationError));
      }
    }

    let input: SubmitThesisInput;
    try {
      const parsedPayload: unknown = JSON.parse(serializedPayload);
      if (!parsedPayload || typeof parsedPayload !== "object" || Array.isArray(parsedPayload)) {
        return err(makeError("VALIDATION_FAILED", "Submission metadata is invalid"));
      }
      input = parsedPayload as SubmitThesisInput;
    } catch {
      return err(makeError("VALIDATION_FAILED", "Submission metadata is invalid"));
    }

    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (title.length < 5) {
      return err(makeError("VALIDATION_FAILED", "Title must be at least 5 characters"));
    }

    const abstract = typeof input.abstract === "string" ? input.abstract.trim() : "";
    if (abstract.length < 50) {
      return err(makeError("VALIDATION_FAILED", "Abstract must be at least 50 characters"));
    }

    const recommendations = typeof input.recommendations === "string"
      ? input.recommendations.trim()
      : "";
    if (recommendations.length < 10) {
      return err(makeError("VALIDATION_FAILED", "Recommendations must be at least 10 characters"));
    }

    const lessons = parseLessonEntries(input.lessons_learned ?? null);
    if (lessons.length === 0) {
      return err(makeError("VALIDATION_FAILED", "Add at least one lesson learned"));
    }
    const lessonsLearned = serializeLessonEntries(lessons);

    if (!Array.isArray(input.authors) || input.authors.length === 0) {
      return err(makeError("VALIDATION_FAILED", "At least one author is required"));
    }

    const normalizedAuthors = input.authors.map((author, index) => ({
      user_id: typeof author.user_id === "string" && UUID_PATTERN.test(author.user_id)
        ? author.user_id
        : null,
      display_name: typeof author.display_name === "string" ? author.display_name.trim() : "",
      contribution_role: author.contribution_role,
      sort_order: Number.isSafeInteger(author.sort_order) && author.sort_order >= 1
        ? author.sort_order
        : index + 1,
    }));

    if (
      normalizedAuthors.some(
        (author) =>
          author.display_name.length < 2
          || (author.contribution_role !== "author" && author.contribution_role !== "adviser"),
      )
      || !normalizedAuthors.some((author) => author.contribution_role === "author")
    ) {
      return err(makeError("VALIDATION_FAILED", "At least one valid author is required"));
    }

    const normalizedTags = Array.isArray(input.tags)
      ? [...new Set(input.tags.map((tag) => (typeof tag === "string" ? tag.trim() : "")).filter(Boolean))]
      : [];
    if (normalizedTags.length === 0) {
      return err(makeError("VALIDATION_FAILED", "At least one tag is required"));
    }

    if (!input.study_type || !["thesis", "capstone"].includes(input.study_type)) {
      return err(makeError("VALIDATION_FAILED", "Study type must be either 'thesis' or 'capstone'"));
    }

    if (!isDepartment(input.department)) {
      return err(makeError("VALIDATION_FAILED", "Department must be CS, IT, or IS."));
    }

    if (!isSerializedResearchAreaIds(input.research_area)) {
      return err(makeError("VALIDATION_FAILED", "Select at least one supported research area."));
    }

    const currentCalendarDate = getCurrentCalendarDate();
    if (!isProjectProgress(input.project_progress)) {
      return err(makeError("VALIDATION_FAILED", "Progress must be work in progress or completed."));
    }

    const proposalApprovedOn = normalizeOptionalString(input.proposal_approved_on);
    if (!proposalApprovedOn || !isValidCalendarDate(proposalApprovedOn)) {
      return err(makeError("VALIDATION_FAILED", "Proposal approval date must be a valid date"));
    }
    if (proposalApprovedOn > currentCalendarDate) {
      return err(makeError("VALIDATION_FAILED", "Proposal approval date cannot be later than today"));
    }

    const isCompleted = input.project_progress === "completed";
    const publicationDate = isCompleted ? normalizeOptionalString(input.publication_date) : null;
    if (publicationDate && (!isValidCalendarDate(publicationDate) || publicationDate > currentCalendarDate)) {
      return err(makeError("VALIDATION_FAILED", "Publication date must be valid and cannot be later than today"));
    }

    const publicationLink = isCompleted ? normalizeOptionalString(input.publication_link) : null;
    if (publicationLink && !isValidHttpUrl(publicationLink)) {
      return err(makeError("VALIDATION_FAILED", "Use a valid publication URL"));
    }

    const deploymentLink = isCompleted ? normalizeOptionalString(input.deployment_link) : null;
    if (deploymentLink) {
      if (input.study_type !== "capstone") {
        return err(makeError("VALIDATION_FAILED", "Only capstones may include a deployment link."));
      }
      if (!isValidHttpUrl(deploymentLink)) {
        return err(makeError("VALIDATION_FAILED", "Use a valid deployment URL"));
      }
    }

    const publicReleaseEnabled = isSchoolPublicReleaseEnabled();
    // Completion and conference evidence only exists for finished studies, and
    // a presentation only applies to theses. Never trust hidden client fields.
    const conference = isCompleted && (!publicReleaseEnabled || input.study_type === "thesis")
      ? normalizeOptionalString(input.conference)
      : null;
    const completedOn = publicReleaseEnabled && isCompleted ? normalizeOptionalString(input.completed_on) : null;
    const conferencePresentedOn = publicReleaseEnabled && isCompleted && input.study_type === "thesis"
      ? normalizeOptionalString(input.conference_presented_on) : null;
    for (const [date, label] of [[completedOn, "Final defense date"], [conferencePresentedOn, "Conference presentation date"]] as const) {
      if (date && (!isValidCalendarDate(date) || date > currentCalendarDate)) {
        return err(makeError("VALIDATION_FAILED", `${label} must be valid and cannot be later than today.`));
      }
    }

    const [progressError] = getProgressRequirementErrors({
      progress: input.project_progress,
      proposalApprovedOn,
      completedOn,
      conferencePresentedOn,
      publicReleaseEnabled,
      publicationDate,
      publicationLink,
      conference,
      hasPrimaryPdf: file instanceof File,
    });
    const repositoryDate = input.project_progress === "completed"
      ? (publicReleaseEnabled ? (completedOn ?? publicationDate ?? proposalApprovedOn) : publicationDate)
      : proposalApprovedOn;
    if (progressError || !repositoryDate) {
      return err(makeError(
        "VALIDATION_FAILED",
        progressError ?? "A date is required to determine the repository year.",
      ));
    }
    const repositoryYear = Number(repositoryDate.slice(0, 4));
    const reviewStatus = publicReleaseEnabled && user.role === "admin" ? "accepted" : "for_review";

    const sql = getSchoolWritePool();

    // Recover an already-committed retry before touching the filesystem.
    const existing = await findSubmissionByRequestId(sql, user.id, requestId);
    if (existing) {
      return ok({ id: Number(existing.id), reviewStatus: publicReleaseEnabled ? existing.review_status : "for_review" });
    }

    if (file instanceof File) {
      try {
        promotedPdf = await stageAndPromoteSchoolPdf(file);
      } catch (fileError) {
        console.error("[school-submission] PDF write failed", {
          requestId,
          code: fileError instanceof SchoolPdfError ? fileError.code : "IO_ERROR",
        });
        return err(makeError("DATABASE_ERROR", "The thesis PDF could not be saved."));
      }
    }

    try {
      const thesisId = await sql.begin(async (tx) => {
        const txSql = tx as unknown as ReturnType<typeof postgres>;
        const [insertedThesis] = await txSql<{ id: number | string }[]>`
          INSERT INTO ${txSql(getSchoolTableIdentifier("theses"))} (
            title,
            abstract,
            department,
            year,
            research_area,
            study_type,
            review_status,
            project_progress,
            proposal_approved_on,
            ${publicReleaseEnabled ? txSql`completed_on, conference_presented_on,` : txSql``}
            publication_date,
            publication_link,
            deployment_link,
            conference,
            recommendations,
            lessons_learned,
            submitted_by_user_id,
            request_id
          )
          VALUES (
            ${title},
            ${abstract},
            ${input.department},
            ${repositoryYear},
            ${input.research_area},
            ${input.study_type},
            ${reviewStatus},
            ${input.project_progress},
            ${proposalApprovedOn},
            ${publicReleaseEnabled ? txSql`${completedOn}, ${conferencePresentedOn},` : txSql``}
            ${publicationDate},
            ${publicationLink},
            ${deploymentLink},
            ${conference},
            ${recommendations},
            ${lessonsLearned},
            ${user.id},
            ${requestId}
          )
          ON CONFLICT (submitted_by_user_id, request_id)
            WHERE submitted_by_user_id IS NOT NULL AND request_id IS NOT NULL
          DO NOTHING
          RETURNING id
        `;

        if (!insertedThesis) {
          throw new DuplicateRequestConflictError();
        }

        const newThesisId = Number(insertedThesis.id);
        if (!Number.isSafeInteger(newThesisId)) {
          throw new Error("Inserted thesis ID is outside safe integer range.");
        }

        for (const author of normalizedAuthors) {
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_authors"))} (
              thesis_id, user_id, display_name, contribution_role, sort_order
            )
            VALUES (
              ${newThesisId},
              ${author.user_id},
              ${author.display_name},
              ${author.contribution_role},
              ${author.sort_order}
            )
          `;
        }

        for (const tag of normalizedTags) {
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_tags"))} (thesis_id, tag)
            VALUES (${newThesisId}, ${tag})
          `;
        }

        if (promotedPdf) {
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_files"))} (
              thesis_id, storage_key, content_type, byte_size, checksum_sha256, is_primary
            )
            VALUES (
              ${newThesisId},
              ${promotedPdf.storageKey},
              ${THESIS_PDF_MIME_TYPE},
              ${promotedPdf.byteSize},
              ${promotedPdf.checksumSha256},
              true
            )
          `;
        }

        await txSql`
          INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
            thesis_id, changed_by_user_id, event, change_description, change_details
          )
          VALUES (
            ${newThesisId},
            ${user.id},
            'submitted',
            ${reviewStatus === "accepted" ? "Administrator submission accepted automatically." : "Submission created for review."},
            ${JSON.stringify({
              project_progress: input.project_progress,
              has_primary_pdf: Boolean(promotedPdf),
              ...(reviewStatus === "accepted" ? {
                initial_review_status: reviewStatus,
                self_approved: true,
                automatic_acceptance: true,
              } : {}),
            })}::jsonb
          )
        `;

        return newThesisId;
      });

      return ok({ id: thesisId, reviewStatus });
    } catch (txError) {
      // Resolve uncertain commit outcome by (user.id, requestId) before cleaning up any file.
      let committed: CommittedSubmissionRow | null = null;
      let lookupFailed = false;
      try {
        committed = await findSubmissionByRequestId(sql, user.id, requestId);
      } catch (lookupError) {
        lookupFailed = true;
        console.error("[school-submission] Uncertain commit outcome; preserving staged PDF for reconciliation", {
          requestId,
          storageKey: promotedPdf?.storageKey ?? null,
          code: sanitizeDbErrorCode(lookupError),
        });
      }

      if (committed) {
        if (promotedPdf && committed.storage_key !== promotedPdf.storageKey) {
          const cleanupCode = await removePromotedSchoolPdf(promotedPdf.storageKey);
          if (cleanupCode) {
            console.error("[school-submission] Unreferenced duplicate PDF needs reconciliation", {
              requestId,
              storageKey: promotedPdf.storageKey,
              cleanupCode,
            });
          }
        }
        return ok({ id: Number(committed.id), reviewStatus: publicReleaseEnabled ? committed.review_status : "for_review" });
      }

      if (!lookupFailed && promotedPdf) {
        // Confirmed transaction failure: remove only the newly created file from this attempt.
        const cleanupCode = await removePromotedSchoolPdf(promotedPdf.storageKey);
        if (cleanupCode) {
          console.error("[school-submission] Unreferenced PDF cleanup failed; record for reconciliation", {
            requestId,
            storageKey: promotedPdf.storageKey,
            cleanupCode,
          });
        }
      }

      if (!(txError instanceof DuplicateRequestConflictError)) {
        console.error("[school-submission] Database transaction failed", {
          requestId,
          code: sanitizeDbErrorCode(txError),
        });
      }
      return err(makeError("DATABASE_ERROR", "The school thesis submission could not be completed."));
    }
  } catch (error) {
    return err(normalizeServiceError(error));
  }
}

/**
 * List the active user's own school-backed submissions for the submissions view.
 */
export async function listOwnSchoolSubmissions(): Promise<ServiceResult<SchoolSubmissionListItem[]>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School submissions are not enabled."));
    }

    const user = await requireSession();
    const sql = getSchoolWritePool();
    const publicReleaseEnabled = isSchoolPublicReleaseEnabled();

    const rows = await sql<{
      id: number | string;
      title: string;
      authors: string[] | null;
      department: string;
      study_type: StudyType;
      project_progress: "in_progress" | "completed" | null;
      review_status: ReviewStatus;
      public_released?: boolean;
      year: number;
      has_primary_pdf: boolean;
      flagged_comment_count: number | string;
      created_at: string;
    }[]>`
      SELECT
        t.id,
        t.title,
        COALESCE(
          (
            SELECT jsonb_agg(ta.display_name ORDER BY ta.sort_order NULLS LAST, ta.id)
            FROM ${sql(getSchoolTableIdentifier("thesis_authors"))} AS ta
            WHERE ta.thesis_id = t.id
              AND ta.contribution_role = 'author'
          ),
          '[]'::jsonb
        ) AS authors,
        t.department,
        t.study_type,
        t.project_progress,
        t.review_status,
        ${publicReleaseEnabled ? sql`(t.public_released_at IS NOT NULL AND t.public_released_by IS NOT NULL) AS public_released,` : sql``}
        t.year,
        EXISTS (
          SELECT 1
          FROM ${sql(getSchoolTableIdentifier("thesis_files"))} AS tf
          WHERE tf.thesis_id = t.id
            AND tf.is_primary = true
            AND tf.content_type = 'application/pdf'
        ) AS has_primary_pdf,
        CASE
          WHEN t.review_status = 'flagged' THEN (
            SELECT count(*)::integer
            FROM ${sql(getSchoolTableIdentifier("thesis_review_comments"))} AS c
            WHERE c.thesis_id = t.id
              AND c.member_revised_at IS NULL
          )
          ELSE 0
        END AS flagged_comment_count,
        t.created_at::text AS created_at
      FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
      WHERE t.submitted_by_user_id = ${user.id}
      ORDER BY t.created_at DESC, t.id DESC
    `;

    return ok(
      rows.map((row) => ({
        id: Number(row.id),
        title: row.title,
        authors: Array.isArray(row.authors)
          ? row.authors.filter((name): name is string => typeof name === "string" && name.length > 0)
          : [],
        department: row.department,
        studyType: row.study_type,
        projectProgress: row.project_progress,
        reviewStatus: row.review_status,
        ...(publicReleaseEnabled ? { publicReleased: Boolean(row.public_released) } : {}),
        year: row.year,
        hasPrimaryPdf: Boolean(row.has_primary_pdf),
        flaggedCommentCount: Number(row.flagged_comment_count ?? 0),
        createdAt: row.created_at,
      })),
    );
  } catch (error) {
    return err(normalizeServiceError(error));
  }
}

/**
 * Count the active user's flagged school-backed submissions for sidebar badges.
 */
export async function countFlaggedSchoolSubmissions(): Promise<ServiceResult<number>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School submissions are not enabled."));
    }

    const user = await requireSession();
    const sql = getSchoolWritePool();

    const [row] = await sql<{ count: number | string }[]>`
      SELECT COUNT(*)::int AS count
      FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
      WHERE t.submitted_by_user_id = ${user.id}
        AND t.review_status = 'flagged'
    `;

    return ok(Number(row?.count ?? 0));
  } catch (error) {
    return err(normalizeServiceError(error));
  }
}
