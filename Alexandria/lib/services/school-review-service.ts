"use server";

import type postgres from "postgres";
import { isDepartment } from "../domain/departments";
import { parseLessonEntries, serializeLessonEntries } from "../domain/lessons";
import { getProgressRequirementErrors, getPublicReleaseRequirementErrors, isProjectProgress, type ProjectProgress } from "../domain/progress-policy";
import { getDirectlyEditedReviewFieldKeys } from "../review/correction-state";
import { isResearchAreaId, isSerializedResearchAreaIds } from "../domain/research-areas";
import { THESIS_PDF_MIME_TYPE, validateThesisPdf } from "../upload/file-validation";
import { getCurrentCalendarDate, isValidCalendarDate, isValidHttpUrl } from "../upload/submission-validation";
import { requireRole, requireSession } from "./_guards";
import { err, makeError, normalizeServiceError, ok } from "./result";
import { getSchoolTableIdentifier, isSchoolPublicReleaseEnabled } from "./school-postgres-config";
import {
  removePromotedSchoolPdf,
  openVerifiedSchoolPdf,
  SchoolPdfError,
  stageAndPromoteSchoolPdf,
  type PromotedSchoolPdf,
} from "./school-thesis-files";
import { getSchoolWritePool, isSchoolThesisUploadEnabled } from "./school-thesis-upload-config";
import { loadSupabaseUserNames } from "./school-user-names";
import type {
  AddReviewCommentInput,
  AdminReplaceSubmissionPdfInput,
  AdminUpdateSubmissionMetadataInput,
  DeleteReviewCommentInput,
  ReviewAuditEvent,
  ReviewAuditEventType,
  ReviewComment,
  ReviewFieldKey,
  ReviewSearchScope,
  ReviewStatus,
  ReviewSubmission,
  ReviewSubmissionListItem,
  ReviewSubmissionListParams,
  ServiceResult,
  SetReviewStatusInput,
  StudyType,
  SubmitThesisInput,
  ThesisAuthor,
} from "./types";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const REVIEWABLE_FIELDS: ReviewFieldKey[] = [
  "title",
  "authors",
  "advisers",
  "department",
  "study_type",
  "project_progress",
  "proposal_approved_on",
  "completed_on",
  "conference_presented_on",
  "publication_date",
  "publication_link",
  "conference",
  "research_area",
  "tags",
  "abstract",
  "recommendations",
  "lessons_learned",
  "pdf_general",
  "deployment_link",
  "teaser_thumbnail",
];
const REVIEW_STATUSES: ReviewStatus[] = ["for_review", "flagged", "accepted", "trashed"];
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SchoolThesisReviewRow = {
  id: number | string;
  title: string;
  abstract: string;
  year: number;
  department: string;
  research_area: string | null;
  review_status: ReviewStatus;
  project_progress: ProjectProgress | null;
  proposal_approved_on: string | null;
  completed_on?: string | null;
  conference_presented_on?: string | null;
  public_released_at?: string | null;
  public_released_by?: string | null;
  release_version?: string;
  publication_date: string | null;
  publication_link: string | null;
  deployment_link: string | null;
  conference: string | null;
  recommendations: string | null;
  lessons_learned: string | null;
  submitted_by_user_id: string | null;
  created_at: string;
  study_type: StudyType;
};

type SchoolAuthorRow = {
  id: number | string;
  thesis_id: number | string;
  user_id: string | null;
  display_name: string;
  contribution_role: "author" | "adviser";
  sort_order: number | null;
};

type SchoolCommentRow = {
  id: number | string;
  thesis_id: number | string;
  field_key: ReviewFieldKey;
  comment: string;
  created_by_user_id: string;
  addressed_at: string | null;
  addressed_by_user_id: string | null;
  member_revised_at: string | null;
  created_at: string;
};

type SchoolAuditRow = {
  id: number | string;
  thesis_id: number | string;
  changed_by_user_id: string;
  event: ReviewAuditEventType;
  change_description: string | null;
  updated_at: string;
};

type SchoolPrimaryFileRow = {
  id: number | string;
  storage_key: string;
  byte_size: number | string;
};

function sanitizeDbErrorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    && /^[A-Z0-9_]{1,32}$/.test(error.code)
    ? error.code
    : undefined;
}

function escapeSearchPattern(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function releaseColumns(sql: ReturnType<typeof postgres>) {
  return isSchoolPublicReleaseEnabled()
    ? sql`completed_on::text AS completed_on, conference_presented_on::text AS conference_presented_on, public_released_at::text AS public_released_at, public_released_by, updated_at::text AS release_version,`
    : sql``;
}

function hasPublicRelease(thesis: { public_released_at?: string | null; public_released_by?: string | null }) {
  return Boolean(thesis.public_released_at && thesis.public_released_by);
}

async function recordReleaseWithdrawal(
  sql: ReturnType<typeof postgres>,
  thesisId: number,
  actor: string,
  reason: string,
  thesis: Pick<SchoolThesisReviewRow, "study_type" | "completed_on" | "conference_presented_on" | "conference" | "deployment_link" | "public_released_at" | "public_released_by">,
  nextReviewStatus: ReviewStatus = "accepted",
  editedFields?: ReviewFieldKey[],
) {
  await sql`
    INSERT INTO ${sql(getSchoolTableIdentifier("thesis_audits"))}
      (thesis_id, changed_by_user_id, event, change_description, change_details)
    VALUES (${thesisId}, ${actor}, 'public_withdrawn', ${reason}, ${JSON.stringify({
      from: "public", to: nextReviewStatus === "accepted" ? "university_only" : "review_restricted",
      reviewStatus: nextReviewStatus, reason, studyType: thesis.study_type,
      completedOn: thesis.completed_on, conferencePresentedOn: thesis.conference_presented_on,
      conference: thesis.conference, deploymentLink: thesis.deployment_link,
      previousReleaseAt: thesis.public_released_at, previousReleaseBy: thesis.public_released_by,
      ...(editedFields?.length ? { editedFields } : {}),
    })}::jsonb)
  `;
}

async function loadSchoolReviewBundle(
  sql: ReturnType<typeof postgres>,
  thesisId: number,
): Promise<ReviewSubmission | null> {
  const [thesis] = await sql<SchoolThesisReviewRow[]>`
    SELECT
      id,
      title,
      abstract,
      year,
      department,
      research_area,
      review_status,
      project_progress,
      proposal_approved_on::text AS proposal_approved_on,
      ${releaseColumns(sql)}
      publication_date::text AS publication_date,
      publication_link,
      deployment_link,
      conference,
      recommendations,
      lessons_learned,
      submitted_by_user_id,
      created_at::text AS created_at,
      study_type
    FROM ${sql(getSchoolTableIdentifier("theses"))}
    WHERE id = ${thesisId}
    LIMIT 1
  `;

  if (!thesis) return null;

  const [authors, tags, files, comments, audits] = await Promise.all([
    sql<SchoolAuthorRow[]>`
      SELECT id, thesis_id, user_id, display_name, contribution_role, sort_order
      FROM ${sql(getSchoolTableIdentifier("thesis_authors"))}
      WHERE thesis_id = ${thesisId}
      ORDER BY contribution_role ASC, sort_order ASC NULLS LAST, id ASC
    `,
    sql<{ tag: string }[]>`
      SELECT tag
      FROM ${sql(getSchoolTableIdentifier("thesis_tags"))}
      WHERE thesis_id = ${thesisId}
      ORDER BY tag ASC
    `,
    sql<SchoolPrimaryFileRow[]>`
      SELECT id, storage_key, byte_size
      FROM ${sql(getSchoolTableIdentifier("thesis_files"))}
      WHERE thesis_id = ${thesisId}
        AND is_primary = true
        AND content_type = 'application/pdf'
      LIMIT 1
    `,
    sql<SchoolCommentRow[]>`
      SELECT
        id,
        thesis_id,
        field_key,
        comment,
        created_by_user_id,
        addressed_at::text AS addressed_at,
        addressed_by_user_id,
        member_revised_at::text AS member_revised_at,
        created_at::text AS created_at
      FROM ${sql(getSchoolTableIdentifier("thesis_review_comments"))}
      WHERE thesis_id = ${thesisId}
      ORDER BY created_at ASC, id ASC
    `,
    sql<SchoolAuditRow[]>`
      SELECT
        id,
        thesis_id,
        changed_by_user_id,
        event,
        change_description,
        updated_at::text AS updated_at
      FROM ${sql(getSchoolTableIdentifier("thesis_audits"))}
      WHERE thesis_id = ${thesisId}
      ORDER BY updated_at DESC, id DESC
    `,
  ]);

  const userNames = await loadSupabaseUserNames([
    ...comments.map((comment) => comment.created_by_user_id),
    ...audits.map((audit) => audit.changed_by_user_id),
  ]);

  const primaryFile = files[0] ?? null;
  const contributorEntries: ThesisAuthor[] = authors.map((author) => ({
    id: Number(author.id),
    user_id: author.user_id,
    display_name: author.display_name,
    contribution_role: author.contribution_role,
    sort_order: author.sort_order,
  }));

  return {
    id: Number(thesis.id),
    title: thesis.title,
    authors: contributorEntries
      .filter((author) => author.contribution_role === "author")
      .map((author) => author.display_name),
    advisers: contributorEntries
      .filter((author) => author.contribution_role === "adviser")
      .map((author) => author.display_name),
    contributorEntries,
    department: thesis.department,
    studyType: thesis.study_type,
    projectProgress: thesis.project_progress,
    proposalApprovedOn: thesis.proposal_approved_on,
    ...(isSchoolPublicReleaseEnabled() ? {
      completedOn: thesis.completed_on ?? null,
      conferencePresentedOn: thesis.conference_presented_on ?? null,
      publicReleased: hasPublicRelease(thesis),
      releaseVersion: thesis.release_version,
    } : {}),
    publicationDate: thesis.publication_date ?? null,
    publicationLink: thesis.publication_link,
    deploymentLink: thesis.deployment_link,
    conference: thesis.conference,
    researchArea: thesis.research_area,
    tags: tags.map((row) => row.tag),
    abstract: thesis.abstract ?? "",
    recommendations: thesis.recommendations,
    lessonsLearned: thesis.lessons_learned,
    submittedAt: thesis.created_at,
    submittedByUserId: thesis.submitted_by_user_id,
    reviewStatus: thesis.review_status,
    primaryFile: primaryFile
      ? {
          fileName: "Thesis PDF",
          fileSize: formatByteSize(Number(primaryFile.byte_size)),
          pdfUrl: `/api/school/theses/${Number(thesis.id)}/file`,
        }
      : null,
    teaserThumbnail: null,
    fieldComments: comments.map((comment): ReviewComment => ({
      id: Number(comment.id),
      thesisId: Number(comment.thesis_id),
      fieldKey: comment.field_key,
      comment: comment.comment,
      createdByUserId: comment.created_by_user_id,
      createdByName: userNames.get(comment.created_by_user_id) ?? "Unknown user",
      createdAt: comment.created_at,
      addressedAt: comment.addressed_at,
      addressedByUserId: comment.addressed_by_user_id,
      memberRevisedAt: comment.member_revised_at,
    })),
    auditEvents: audits.map((audit): ReviewAuditEvent => ({
      id: Number(audit.id),
      thesisId: Number(audit.thesis_id),
      event: audit.event,
      description: audit.change_description || "Thesis activity recorded.",
      createdByName: userNames.get(audit.changed_by_user_id) ?? "Unknown user",
      createdAt: audit.updated_at,
    })),
  };
}

function validateAndMergeMetadata(
  existing: SchoolThesisReviewRow,
  values: Partial<SubmitThesisInput>,
  enforceCompletedRequirements: boolean,
  hasPrimaryPdf: boolean,
  options?: { allowNullDates?: boolean },
) {
  const allowNullDates = options?.allowNullDates === true;
  const title = values.title !== undefined ? values.title.trim() : existing.title;
  if (title.length < 5) {
    return { error: "Title must be at least 5 characters" };
  }

  const abstract = values.abstract !== undefined ? values.abstract.trim() : existing.abstract;
  if (abstract.length < 50) {
    return { error: "Abstract must be at least 50 characters" };
  }

  const department = values.department !== undefined ? values.department : existing.department;
  if (!isDepartment(department)) {
    return { error: "Department must be CS, IT, or IS." };
  }

  const studyType = values.study_type !== undefined ? values.study_type : existing.study_type;
  if (!["thesis", "capstone"].includes(studyType)) {
    return { error: "Study type must be thesis or capstone." };
  }

  const projectProgress = values.project_progress !== undefined
    ? values.project_progress
    : existing.project_progress;
  if (!isProjectProgress(projectProgress)) {
    return { error: "Progress must be work in progress or completed." };
  }

  const researchArea = values.research_area !== undefined
    ? values.research_area
    : existing.research_area;
  if (!researchArea || !isSerializedResearchAreaIds(researchArea)) {
    return { error: "Select at least one supported research area." };
  }

  const currentCalendarDate = getCurrentCalendarDate();
  const publicReleaseEnabled = isSchoolPublicReleaseEnabled();
  const proposalApprovedOn = values.proposal_approved_on !== undefined
    ? normalizeOptionalString(values.proposal_approved_on)
    : existing.proposal_approved_on;
  if (!proposalApprovedOn) {
    if (!allowNullDates) {
      return { error: "Proposal approval date must be valid." };
    }
  } else if (!isValidCalendarDate(proposalApprovedOn)) {
    return { error: "Proposal approval date must be valid." };
  } else if (proposalApprovedOn > currentCalendarDate) {
    return { error: "Proposal approval date cannot be later than today." };
  }

  const isCompleted = projectProgress === "completed";
  // Evidence for a finished study is meaningless on work in progress; never keep it.
  const dropsCompletionEvidence = publicReleaseEnabled && !isCompleted;
  const completedOn = publicReleaseEnabled && isCompleted
    ? (values.completed_on !== undefined ? normalizeOptionalString(values.completed_on) : existing.completed_on ?? null)
    : null;
  const conferencePresentedOn = publicReleaseEnabled && isCompleted && studyType === "thesis"
    ? (values.conference_presented_on !== undefined ? normalizeOptionalString(values.conference_presented_on) : existing.conference_presented_on ?? null)
    : null;
  for (const [date, label] of [[completedOn, "Final defense date"], [conferencePresentedOn, "Conference presentation date"]] as const) {
    if (date && (!isValidCalendarDate(date) || date > currentCalendarDate)) {
      return { error: `${label} must be valid and cannot be later than today.` };
    }
  }

  const publicationDate = dropsCompletionEvidence
    ? null
    : values.publication_date !== undefined
      ? normalizeOptionalString(values.publication_date)
      : existing.publication_date;
  if (publicationDate && (!isValidCalendarDate(publicationDate) || publicationDate > currentCalendarDate)) {
    return { error: "Publication date must be valid and cannot be later than today." };
  }

  const publicationLink = dropsCompletionEvidence
    ? null
    : values.publication_link !== undefined
      ? normalizeOptionalString(values.publication_link)
      : existing.publication_link;
  if (publicationLink && !isValidHttpUrl(publicationLink)) {
    return { error: "Use a valid publication URL." };
  }

  const deploymentLink = dropsCompletionEvidence
    ? null
    : values.deployment_link !== undefined
      ? normalizeOptionalString(values.deployment_link)
      : studyType !== "capstone" ? null : existing.deployment_link;
  if (deploymentLink) {
    if (studyType !== "capstone") {
      return { error: "Only capstones may include a deployment link." };
    }
    if (!isValidHttpUrl(deploymentLink)) {
      return { error: "Deployment links must use http:// or https://." };
    }
  }

  const conference = dropsCompletionEvidence || (publicReleaseEnabled && studyType !== "thesis")
    ? null
    : values.conference !== undefined
      ? normalizeOptionalString(values.conference)
      : existing.conference;

  const recommendations = values.recommendations !== undefined
    ? normalizeOptionalString(values.recommendations)
    : existing.recommendations;
  if (recommendations !== null && recommendations.length < 10) {
    return { error: "Recommendations must be at least 10 characters." };
  }

  const lessonsLearned = values.lessons_learned !== undefined
    ? serializeLessonEntries(parseLessonEntries(values.lessons_learned))
    : existing.lessons_learned;
  if (values.lessons_learned !== undefined && !lessonsLearned) {
    return { error: "Add at least one lesson learned." };
  }

  let normalizedAuthors:
    | Array<{
        user_id: string | null;
        display_name: string;
        contribution_role: "author" | "adviser";
        sort_order: number;
      }>
    | null = null;
  if (values.authors !== undefined) {
    if (!Array.isArray(values.authors) || values.authors.length === 0) {
      return { error: "At least one author is required." };
    }
    normalizedAuthors = values.authors.map((author, index) => ({
      user_id: typeof author.user_id === "string" && UUID_PATTERN.test(author.user_id)
        ? author.user_id
        : null,
      display_name: typeof author.display_name === "string" ? author.display_name.trim() : "",
      contribution_role: author.contribution_role,
      sort_order: Number.isSafeInteger(author.sort_order) && author.sort_order >= 0
        ? author.sort_order
        : index,
    }));
    if (
      normalizedAuthors.some(
        (author) =>
          author.display_name.length < 2
          || (author.contribution_role !== "author" && author.contribution_role !== "adviser"),
      )
      || !normalizedAuthors.some((author) => author.contribution_role === "author")
    ) {
      return { error: "At least one valid author is required." };
    }
  }

  let normalizedTags: string[] | null = null;
  if (values.tags !== undefined) {
    normalizedTags = [
      ...new Set(
        values.tags.map((tag) => (typeof tag === "string" ? tag.trim() : "")).filter(Boolean),
      ),
    ];
    if (normalizedTags.length === 0) {
      return { error: "At least one tag is required." };
    }
  }

  if (enforceCompletedRequirements || projectProgress === "completed") {
    const [progressError] = getProgressRequirementErrors({
      progress: projectProgress,
      proposalApprovedOn,
      completedOn,
      conferencePresentedOn,
      publicReleaseEnabled,
      publicationDate,
      publicationLink,
      conference,
      hasPrimaryPdf,
      requireProposalApprovedOn: !allowNullDates,
    });
    if (progressError) {
      return { error: progressError };
    }
  }

  const repositoryDate = projectProgress === "completed" ? (publicReleaseEnabled ? completedOn : publicationDate) : proposalApprovedOn;
  const year = repositoryDate ? Number(repositoryDate.slice(0, 4)) : existing.year;

  return {
    data: {
      title,
      abstract,
      department,
      year,
      researchArea,
      studyType,
      projectProgress,
      proposalApprovedOn,
      completedOn,
      conferencePresentedOn,
      publicationDate,
      publicationLink,
      deploymentLink: studyType === "capstone" ? deploymentLink : null,
      conference,
      recommendations,
      lessonsLearned,
      normalizedAuthors,
      normalizedTags,
    },
  };
}

function getRevisedFieldKeys(
  values: Partial<SubmitThesisInput>,
  replacedPdf: boolean,
): ReviewFieldKey[] {
  const keys: ReviewFieldKey[] = [];
  const mappedFields: Array<[keyof SubmitThesisInput, ReviewFieldKey]> = [
    ["title", "title"],
    ["department", "department"],
    ["study_type", "study_type"],
    ["project_progress", "project_progress"],
    ["proposal_approved_on", "proposal_approved_on"],
    ...(isSchoolPublicReleaseEnabled() ? [["completed_on", "completed_on"], ["conference_presented_on", "conference_presented_on"]] as Array<[keyof SubmitThesisInput, ReviewFieldKey]> : []),
    ["publication_date", "publication_date"],
    ["publication_link", "publication_link"],
    ["deployment_link", "deployment_link"],
    ["conference", "conference"],
    ["research_area", "research_area"],
    ["tags", "tags"],
    ["abstract", "abstract"],
    ["recommendations", "recommendations"],
    ["lessons_learned", "lessons_learned"],
  ];

  for (const [inputKey, fieldKey] of mappedFields) {
    if (values[inputKey] !== undefined) {
      keys.push(fieldKey);
    }
  }

  if (values.authors !== undefined) {
    keys.push("authors", "advisers");
  }
  if (replacedPdf) {
    keys.push("pdf_general");
  }

  return [...new Set(keys)];
}

export async function listSchoolReviewSubmissions(
  params: ReviewSubmissionListParams = {},
): Promise<ServiceResult<ReviewSubmissionListItem[]>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }

    const reviewer = await requireRole(["admin", "moderator"]);
    if (params.reviewStatus && !REVIEW_STATUSES.includes(params.reviewStatus)) {
      return err(makeError("VALIDATION_FAILED", "A valid review status is required."));
    }
    if (params.reviewStatus === "trashed" && reviewer.role !== "admin") {
      return err(makeError("FORBIDDEN", "Only administrators can view trashed submissions."));
    }
    if (params.department && !isDepartment(params.department)) {
      return err(makeError("VALIDATION_FAILED", "Department must be CS, IT, or IS."));
    }
    if (params.researchArea && !isResearchAreaId(params.researchArea)) {
      return err(makeError("VALIDATION_FAILED", "A valid research area is required."));
    }
    const searchScope: ReviewSearchScope =
      params.searchScope === "author" || params.searchScope === "adviser"
        ? params.searchScope
        : "title";

    const page = typeof params.page === "number" && Number.isInteger(params.page) && params.page >= 1
      ? params.page
      : 1;
    const limit = typeof params.limit === "number" && Number.isInteger(params.limit) && params.limit >= 1
      ? Math.min(params.limit, MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;
    const offset = (page - 1) * limit;
    const search = params.q?.trim() ?? "";
    const searchPattern = search ? escapeSearchPattern(search) : null;
    const researchAreaPattern = params.researchArea
      ? `(^|,)[[:space:]]*(${params.researchArea})[[:space:]]*(,|$)`
      : null;

    const sql = getSchoolWritePool();
    const [result] = await sql<{
      total_count: string;
      items: Array<Omit<ReviewSubmissionListItem, "id"> & { id: number | string }>;
    }[]>`
      WITH matching AS (
        SELECT t.id, t.created_at
        FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
        WHERE ${
          params.reviewStatus
            ? sql`t.review_status = ${params.reviewStatus}`
            : sql`t.review_status <> 'trashed'`
        }
        ${params.department ? sql`AND t.department = ${params.department}` : sql``}
        ${researchAreaPattern ? sql`AND t.research_area ~ ${researchAreaPattern}` : sql``}
        ${searchPattern ? (
          searchScope === "author" || searchScope === "adviser"
            ? sql`AND EXISTS (
                SELECT 1
                FROM ${sql(getSchoolTableIdentifier("thesis_authors"))} AS a
                WHERE a.thesis_id = t.id
                  AND a.contribution_role = ${searchScope}
                  AND a.display_name ~* ${searchPattern}
              )`
            : sql`AND t.title ~* ${searchPattern}`
        ) : sql``}
      ),
      paged AS (
        SELECT id
        FROM matching
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      )
      SELECT
        (SELECT count(*)::text FROM matching) AS total_count,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', t.id,
                'title', t.title,
                'authors', COALESCE(
                  (
                    SELECT jsonb_agg(ta.display_name ORDER BY ta.sort_order NULLS LAST, ta.id)
                    FROM ${sql(getSchoolTableIdentifier("thesis_authors"))} AS ta
                    WHERE ta.thesis_id = t.id AND ta.contribution_role = 'author'
                  ),
                  '[]'::jsonb
                ),
                'department', t.department,
                'studyType', t.study_type,
                'submittedAt', t.created_at::text,
                'reviewStatus', t.review_status,
                ${isSchoolPublicReleaseEnabled() ? sql`'projectProgress', t.project_progress, 'publicReleased', (t.public_released_at IS NOT NULL AND t.public_released_by IS NOT NULL),` : sql``}
                'year', t.year,
                'researchArea', t.research_area,
                'abstractPreview', left(t.abstract, 400),
                'commentCount', (
                  SELECT count(*)::integer
                  FROM ${sql(getSchoolTableIdentifier("thesis_review_comments"))} AS c
                  WHERE c.thesis_id = t.id
                )
              )
              ORDER BY t.created_at DESC, t.id DESC
            )
            FROM paged
            JOIN ${sql(getSchoolTableIdentifier("theses"))} AS t ON t.id = paged.id
          ),
          '[]'::jsonb
        ) AS items
    `;

    const totalCount = Number(result?.total_count ?? 0);
    return ok(
      (result?.items ?? []).map((item) => ({
        ...item,
        id: Number(item.id),
      })),
      { total_count: totalCount, page, limit },
    );
  } catch (error) {
    return err(normalizeServiceError(error, "School review submissions could not be loaded."));
  }
}

export async function getSchoolReviewSubmission(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    const reviewer = await requireRole(["admin", "moderator"]);
    const sql = getSchoolWritePool();
    const submission = await loadSchoolReviewBundle(sql, thesisId);
    if (!submission) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    if (submission.reviewStatus === "trashed" && reviewer.role !== "admin") {
      return err(makeError("FORBIDDEN", "Only administrators can view trashed submissions."));
    }

    return ok(submission);
  } catch (error) {
    return err(normalizeServiceError(error, "School review submission could not be loaded."));
  }
}

export async function addSchoolReviewComment(
  input: AddReviewCommentInput,
): Promise<ServiceResult<ReviewComment>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }
    if (!REVIEWABLE_FIELDS.includes(input.fieldKey) || (!isSchoolPublicReleaseEnabled() && (input.fieldKey === "completed_on" || input.fieldKey === "conference_presented_on"))) {
      return err(makeError("VALIDATION_FAILED", "A valid review field is required."));
    }

    const commentText = input.comment.trim();
    if (!commentText) {
      return err(makeError("VALIDATION_FAILED", "A review comment is required."));
    }

    const reviewer = await requireRole(["admin", "moderator"]);
    const sql = getSchoolWritePool();

    const created = await sql.begin(async (tx) => {
      const txSql = tx as unknown as ReturnType<typeof postgres>;
      const [thesis] = await txSql<{
        id: number | string;
        review_status: ReviewStatus;
        submitted_by_user_id: string | null;
      }[]>`
        SELECT id, review_status, submitted_by_user_id
        FROM ${txSql(getSchoolTableIdentifier("theses"))}
        WHERE id = ${input.thesisId}
        FOR UPDATE
      `;

      if (!thesis) {
        throw makeError("NOT_FOUND", "Thesis not found.");
      }

      if (reviewer.role === "moderator" && thesis.submitted_by_user_id === reviewer.id) {
        throw makeError(
          "FORBIDDEN",
          "Moderators cannot review or comment on their own submissions.",
        );
      }

      if (thesis.review_status !== "for_review" && thesis.review_status !== "flagged") {
        throw makeError(
          "VALIDATION_FAILED",
          "Comments can only be added while a submission is under review or flagged.",
        );
      }

      const [inserted] = await txSql<SchoolCommentRow[]>`
        INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_review_comments"))} (
          thesis_id, field_key, comment, created_by_user_id
        )
        VALUES (
          ${input.thesisId}, ${input.fieldKey}, ${commentText}, ${reviewer.id}
        )
        RETURNING
          id,
          thesis_id,
          field_key,
          comment,
          created_by_user_id,
          addressed_at::text AS addressed_at,
          addressed_by_user_id,
          member_revised_at::text AS member_revised_at,
          created_at::text AS created_at
      `;

      await txSql`
        INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
          thesis_id, changed_by_user_id, event, change_description, change_details
        )
        VALUES (
          ${input.thesisId},
          ${reviewer.id},
          'comment_added',
          ${`Added review feedback on ${input.fieldKey}.`},
          ${JSON.stringify({ field_key: input.fieldKey })}::jsonb
        )
      `;

      return inserted;
    });

    return ok({
      id: Number(created.id),
      thesisId: Number(created.thesis_id),
      fieldKey: created.field_key,
      comment: created.comment,
      createdByUserId: created.created_by_user_id,
      createdByName: reviewer.profile_name || "Reviewer",
      createdAt: created.created_at,
      addressedAt: created.addressed_at,
      addressedByUserId: created.addressed_by_user_id,
      memberRevisedAt: created.member_revised_at,
    });
  } catch (error) {
    return err(normalizeServiceError(error, "The review comment could not be added."));
  }
}

export async function deleteSchoolReviewComment(
  input: DeleteReviewCommentInput,
): Promise<ServiceResult<{ id: number; thesisId: number }>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }
    if (!Number.isSafeInteger(input.commentId) || input.commentId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid comment id is required."));
    }

    const reviewer = await requireRole(["admin", "moderator"]);
    const sql = getSchoolWritePool();

    const deleted = await sql.begin(async (tx) => {
      const txSql = tx as unknown as ReturnType<typeof postgres>;
      const [thesis] = await txSql<{
        id: number | string;
        review_status: ReviewStatus;
        submitted_by_user_id: string | null;
      }[]>`
        SELECT id, review_status, submitted_by_user_id
        FROM ${txSql(getSchoolTableIdentifier("theses"))}
        WHERE id = ${input.thesisId}
        FOR UPDATE
      `;

      if (!thesis) {
        throw makeError("NOT_FOUND", "Thesis not found.");
      }

      if (reviewer.role === "moderator" && thesis.submitted_by_user_id === reviewer.id) {
        throw makeError(
          "FORBIDDEN",
          "Moderators cannot review or modify comments on their own submissions.",
        );
      }

      if (thesis.review_status !== "for_review" && thesis.review_status !== "flagged") {
        throw makeError(
          "VALIDATION_FAILED",
          "Comments can only be removed while a submission is under review or flagged.",
        );
      }

      const [existingComment] = await txSql<{
        id: number | string;
        thesis_id: number | string;
        created_by_user_id: string;
      }[]>`
        SELECT id, thesis_id, created_by_user_id
        FROM ${txSql(getSchoolTableIdentifier("thesis_review_comments"))}
        WHERE id = ${input.commentId}
          AND thesis_id = ${input.thesisId}
      `;

      if (!existingComment) {
        throw makeError("NOT_FOUND", "Review comment not found.");
      }

      if (
        reviewer.role !== "admin" &&
        existingComment.created_by_user_id !== reviewer.id
      ) {
        throw makeError(
          "FORBIDDEN",
          "Only the comment author or an administrator can remove this comment.",
        );
      }

      const [removed] = await txSql<{ id: number | string }[]>`
        DELETE FROM ${txSql(getSchoolTableIdentifier("thesis_review_comments"))}
        WHERE id = ${input.commentId}
          AND thesis_id = ${input.thesisId}
        RETURNING id
      `;

      if (!removed) {
        throw makeError("NOT_FOUND", "Review comment not found.");
      }

      return Number(removed.id);
    });

    return ok({ id: deleted, thesisId: input.thesisId });
  } catch (error) {
    return err(normalizeServiceError(error, "The review comment could not be removed."));
  }
}

export async function setSchoolReviewStatus(
  input: SetReviewStatusInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }
    if (!REVIEW_STATUSES.includes(input.nextStatus)) {
      return err(makeError("VALIDATION_FAILED", "A valid next review status is required."));
    }

    const reviewer = await requireRole(["admin"]);
    const sql = getSchoolWritePool();

    await sql.begin(async (tx) => {
      const txSql = tx as unknown as ReturnType<typeof postgres>;
      const [thesis] = await txSql<SchoolThesisReviewRow[]>`
        SELECT
          id,
          title,
          abstract,
          year,
          department,
          research_area,
          review_status,
          project_progress,
          proposal_approved_on::text AS proposal_approved_on,
          ${releaseColumns(txSql)}
          publication_date::text AS publication_date,
          publication_link,
          deployment_link,
          conference,
          recommendations,
          lessons_learned,
          submitted_by_user_id,
          created_at::text AS created_at,
          study_type
        FROM ${txSql(getSchoolTableIdentifier("theses"))}
        WHERE id = ${input.thesisId}
        FOR UPDATE
      `;

      if (!thesis) {
        throw makeError("NOT_FOUND", "Thesis not found.");
      }

      const previousStatus = thesis.review_status;
      if (previousStatus === input.nextStatus) {
        throw makeError("VALIDATION_FAILED", "The submission is already in that status.");
      }

      if (input.nextStatus === "accepted") {
        if (previousStatus !== "for_review") {
          throw makeError("VALIDATION_FAILED", "Only pending submissions can be approved.");
        }
        if (!isProjectProgress(thesis.project_progress)) {
          throw makeError("VALIDATION_FAILED", "Set a valid project progress before accepting this submission.");
        }

        const [primaryFile] = await txSql<{ id: number | string }[]>`
          SELECT id
          FROM ${txSql(getSchoolTableIdentifier("thesis_files"))}
          WHERE thesis_id = ${input.thesisId}
            AND is_primary = true
            AND content_type = 'application/pdf'
          LIMIT 1
        `;
        const [progressError] = getProgressRequirementErrors({
          progress: thesis.project_progress,
          proposalApprovedOn: thesis.proposal_approved_on,
          completedOn: thesis.completed_on,
          conferencePresentedOn: thesis.study_type === "thesis" ? thesis.conference_presented_on : null,
          publicReleaseEnabled: isSchoolPublicReleaseEnabled(),
          publicationDate: thesis.publication_date,
          publicationLink: thesis.publication_link,
          conference: thesis.conference,
          hasPrimaryPdf: Boolean(primaryFile),
        });
        if (progressError) {
          throw makeError("VALIDATION_FAILED", progressError);
        }
      } else if (input.nextStatus === "flagged") {
        if (previousStatus !== "for_review") {
          throw makeError("VALIDATION_FAILED", "Only pending submissions can be flagged for revision.");
        }
        const [unrevisedComment] = await txSql<{ id: number | string }[]>`
          SELECT id
          FROM ${txSql(getSchoolTableIdentifier("thesis_review_comments"))}
          WHERE thesis_id = ${input.thesisId}
            AND member_revised_at IS NULL
          LIMIT 1
        `;
        if (!unrevisedComment) {
          throw makeError(
            "VALIDATION_FAILED",
            "Add at least one review comment before flagging this submission for revision.",
          );
        }
      } else if (input.nextStatus === "for_review") {
        if (previousStatus !== "accepted" && previousStatus !== "trashed") {
          throw makeError(
            "VALIDATION_FAILED",
            "Only approved or trashed submissions can be returned to review by an administrator.",
          );
        }
      }

      await txSql`
        UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
        SET review_status = ${input.nextStatus},
            ${hasPublicRelease(thesis) ? txSql`public_released_at = NULL, public_released_by = NULL,` : txSql``}
            updated_at = now()
        WHERE id = ${input.thesisId}
      `;
      if (hasPublicRelease(thesis)) {
        await recordReleaseWithdrawal(txSql, input.thesisId, reviewer.id, "Public access withdrawn because review status changed.", thesis, input.nextStatus);
      }

      await txSql`
        INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
          thesis_id, changed_by_user_id, event, change_description, change_details
        )
        VALUES (
          ${input.thesisId},
          ${reviewer.id},
          'status_changed',
          ${`Changed review status from ${previousStatus} to ${input.nextStatus}.`},
          ${JSON.stringify({
            from: previousStatus,
            to: input.nextStatus,
            self_approved:
              input.nextStatus === "accepted" && thesis.submitted_by_user_id === reviewer.id,
          })}::jsonb
        )
      `;
    });

    const refreshed = await loadSchoolReviewBundle(sql, input.thesisId);
    if (!refreshed) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    return ok(refreshed);
  } catch (error) {
    return err(normalizeServiceError(error, "The review status could not be changed."));
  }
}

export async function finalizeSchoolReviewAcceptance(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    await requireRole(["admin"]);
    const sql = getSchoolWritePool();
    const [unrevisedComment] = await sql<{ id: number | string }[]>`
      SELECT id
      FROM ${sql(getSchoolTableIdentifier("thesis_review_comments"))}
      WHERE thesis_id = ${thesisId}
        AND member_revised_at IS NULL
      LIMIT 1
    `;
    if (unrevisedComment) {
      return err(
        makeError(
          "VALIDATION_FAILED",
          "Resolve or remove all revision comments before approving this submission.",
        ),
      );
    }

    return setSchoolReviewStatus({ thesisId, nextStatus: "accepted" });
  } catch (error) {
    return err(normalizeServiceError(error, "The submission could not be approved."));
  }
}

export async function setSchoolPublicRelease(input: {
  thesisId: number;
  makePublic: boolean;
  evidenceConfirmed?: boolean;
  expectedVersion?: string;
}): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!isSchoolPublicReleaseEnabled() || !(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "Public release is not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1 || typeof input.makePublic !== "boolean") {
      return err(makeError("VALIDATION_FAILED", "A valid release request is required."));
    }
    const reviewer = await requireRole(["admin", "moderator"]);
    const sql = getSchoolWritePool();
    await sql.begin(async (tx) => {
      const txSql = tx as unknown as ReturnType<typeof postgres>;
      const [thesis] = await txSql<SchoolThesisReviewRow[]>`
        SELECT id, ${releaseColumns(txSql)} study_type, project_progress, review_status,
               proposal_approved_on::text AS proposal_approved_on,
               conference, deployment_link, submitted_by_user_id
        FROM ${txSql(getSchoolTableIdentifier("theses"))}
        WHERE id = ${input.thesisId}
        FOR UPDATE
      `;
      if (!thesis) throw makeError("NOT_FOUND", "Thesis not found.");
      if (reviewer.role === "moderator" && thesis.submitted_by_user_id === reviewer.id) {
        throw makeError("FORBIDDEN", "Another moderator or administrator must manage public access to your study.");
      }
      if (thesis.review_status !== "accepted") {
        throw makeError("VALIDATION_FAILED", "Only accepted studies can be publicly released.");
      }
      if (hasPublicRelease(thesis) === input.makePublic) return;

      if (!input.makePublic) {
        await txSql`UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
          SET public_released_at = NULL, public_released_by = NULL, updated_at = now()
          WHERE id = ${input.thesisId}`;
        await recordReleaseWithdrawal(txSql, input.thesisId, reviewer.id, "Staff withdrew public access.", thesis);
        return;
      }
      if (!input.expectedVersion || input.expectedVersion !== thesis.release_version) {
        throw makeError("VALIDATION_FAILED", "The submission has changed. Reload and review the current evidence before release.");
      }

      const [primaryFile] = await txSql<SchoolPrimaryFileRow[]>`
        SELECT id, storage_key, byte_size FROM ${txSql(getSchoolTableIdentifier("thesis_files"))}
        WHERE thesis_id = ${input.thesisId} AND is_primary = true AND content_type = 'application/pdf'
        LIMIT 1
      `;
      const [releaseError] = getPublicReleaseRequirementErrors({
        progress: thesis.project_progress,
        studyType: thesis.study_type,
        proposalApprovedOn: thesis.proposal_approved_on,
        completedOn: thesis.completed_on ?? null,
        conferencePresentedOn: thesis.conference_presented_on ?? null,
        conference: thesis.conference,
        hasPrimaryPdf: Boolean(primaryFile),
        evidenceConfirmed: input.evidenceConfirmed === true,
        today: getCurrentCalendarDate(),
      });
      if (releaseError) throw makeError("VALIDATION_FAILED", releaseError);
      try {
        const pdf = await openVerifiedSchoolPdf(primaryFile.storage_key);
        await pdf.stream.cancel();
        if (pdf.size !== Number(primaryFile.byte_size)) throw new Error("PDF size mismatch");
      } catch {
        throw makeError("VALIDATION_FAILED", "The final PDF could not be verified on the school storage server.");
      }
      await txSql`UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
        SET public_released_at = now(), public_released_by = ${reviewer.id}, updated_at = now()
        WHERE id = ${input.thesisId}`;
      await txSql`
        INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))}
          (thesis_id, changed_by_user_id, event, change_description, change_details)
        VALUES (${input.thesisId}, ${reviewer.id}, 'public_released', 'Staff verified release requirements and permission to share.',
          ${JSON.stringify({ from: "university_only", to: "public", studyType: thesis.study_type,
            completedOn: thesis.completed_on, conference: thesis.conference,
            conferencePresentedOn: thesis.conference_presented_on, deploymentLink: thesis.deployment_link,
            deploymentVerified: thesis.study_type === "capstone", permissionToShareConfirmed: true,
            selfReleased: thesis.submitted_by_user_id === reviewer.id,
            primaryFileId: Number(primaryFile.id) })}::jsonb)
      `;
    });
    const refreshed = await loadSchoolReviewBundle(sql, input.thesisId);
    return refreshed ? ok(refreshed) : err(makeError("NOT_FOUND", "Thesis not found."));
  } catch (error) {
    return err(normalizeServiceError(error, "Public access could not be changed."));
  }
}

export async function adminUpdateSchoolSubmissionMetadata(
  input: AdminUpdateSubmissionMetadataInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    const correctionReason = input.correctionReason.trim();
    if (!correctionReason) {
      return err(makeError("VALIDATION_FAILED", "A correction reason is required."));
    }
    if (correctionReason.length > 500) {
      return err(makeError("VALIDATION_FAILED", "The correction reason must be 500 characters or fewer."));
    }

    const reviewer = await requireRole(["admin"]);
    const sql = getSchoolWritePool();

    await sql.begin(async (tx) => {
      const txSql = tx as unknown as ReturnType<typeof postgres>;
      const [thesis] = await txSql<SchoolThesisReviewRow[]>`
        SELECT
          id,
          title,
          abstract,
          year,
          department,
          research_area,
          review_status,
          project_progress,
          proposal_approved_on::text AS proposal_approved_on,
          ${releaseColumns(txSql)}
          publication_date::text AS publication_date,
          publication_link,
          deployment_link,
          conference,
          recommendations,
          lessons_learned,
          submitted_by_user_id,
          created_at::text AS created_at,
          study_type
        FROM ${txSql(getSchoolTableIdentifier("theses"))}
        WHERE id = ${input.thesisId}
        FOR UPDATE
      `;

      if (!thesis) {
        throw makeError("NOT_FOUND", "Thesis not found.");
      }
      if (thesis.review_status === "trashed") {
        throw makeError("FORBIDDEN", "Restore a trashed submission before editing metadata.");
      }

      const [primaryFile] = await txSql<{ id: number | string }[]>`
        SELECT id
        FROM ${txSql(getSchoolTableIdentifier("thesis_files"))}
        WHERE thesis_id = ${input.thesisId}
          AND is_primary = true
          AND content_type = 'application/pdf'
        LIMIT 1
      `;

      const validated = validateAndMergeMetadata(
        thesis,
        input.values,
        thesis.review_status === "accepted",
        Boolean(primaryFile),
        { allowNullDates: true },
      );
      if ("error" in validated) {
        throw makeError("VALIDATION_FAILED", validated.error ?? "Invalid metadata changes.");
      }

      const next = validated.data;
      const existingAuthors = next.normalizedAuthors
        ? await txSql<{ display_name: string; contribution_role: "author" | "adviser" }[]>`
            SELECT display_name, contribution_role
            FROM ${txSql(getSchoolTableIdentifier("thesis_authors"))}
            WHERE thesis_id = ${input.thesisId}
            ORDER BY contribution_role ASC, sort_order ASC, id ASC
          `
        : [];
      const existingTags = next.normalizedTags
        ? await txSql<{ tag: string }[]>`
            SELECT tag
            FROM ${txSql(getSchoolTableIdentifier("thesis_tags"))}
            WHERE thesis_id = ${input.thesisId}
            ORDER BY tag ASC
          `
        : [];

      const editedFieldKeys = getDirectlyEditedReviewFieldKeys(
        {
          title: thesis.title,
          department: thesis.department,
          studyType: thesis.study_type,
          projectProgress: thesis.project_progress,
          proposalApprovedOn: thesis.proposal_approved_on,
          completedOn: thesis.completed_on,
          conferencePresentedOn: thesis.conference_presented_on,
          publicationDate: thesis.publication_date,
          publicationLink: thesis.publication_link,
          deploymentLink: thesis.deployment_link,
          conference: thesis.conference,
          researchArea: thesis.research_area,
          abstract: thesis.abstract,
          recommendations: thesis.recommendations,
          lessonsLearned: thesis.lessons_learned,
          authors: existingAuthors
            .filter((entry) => entry.contribution_role === "author")
            .map((entry) => entry.display_name),
          advisers: existingAuthors
            .filter((entry) => entry.contribution_role === "adviser")
            .map((entry) => entry.display_name),
          tags: existingTags.map((entry) => entry.tag),
        },
        {
          title: next.title,
          department: next.department,
          studyType: next.studyType,
          projectProgress: next.projectProgress,
          proposalApprovedOn: next.proposalApprovedOn,
          completedOn: next.completedOn ?? undefined,
          conferencePresentedOn: next.conferencePresentedOn ?? undefined,
          publicationDate: next.publicationDate,
          publicationLink: next.publicationLink,
          deploymentLink: next.deploymentLink,
          conference: next.conference,
          researchArea: next.researchArea,
          abstract: next.abstract,
          recommendations: next.recommendations,
          lessonsLearned: next.lessonsLearned,
          authors: next.normalizedAuthors
            ?.filter((entry) => entry.contribution_role === "author")
            .map((entry) => entry.display_name),
          advisers: next.normalizedAuthors
            ?.filter((entry) => entry.contribution_role === "adviser")
            .map((entry) => entry.display_name),
          tags: next.normalizedTags,
        },
      );

      const releaseCriticalFields: ReviewFieldKey[] = ["study_type", "project_progress", "proposal_approved_on", "conference", "deployment_link", "authors", "advisers"];
      const criticalEdits = editedFieldKeys.filter((key) => releaseCriticalFields.includes(key));
      const revokeRelease = hasPublicRelease(thesis) && criticalEdits.length > 0;
      await txSql`
        UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
        SET
          title = ${next.title},
          abstract = ${next.abstract},
          department = ${next.department},
          year = ${next.year},
          research_area = ${next.researchArea},
          study_type = ${next.studyType},
          project_progress = ${next.projectProgress},
          proposal_approved_on = ${next.proposalApprovedOn},
          ${isSchoolPublicReleaseEnabled() ? txSql`completed_on = ${next.completedOn}, conference_presented_on = ${next.conferencePresentedOn},` : txSql``}
          ${revokeRelease ? txSql`public_released_at = NULL, public_released_by = NULL,` : txSql``}
          publication_date = ${next.publicationDate},
          publication_link = ${next.publicationLink},
          deployment_link = ${next.deploymentLink},
          conference = ${next.conference},
          recommendations = ${next.recommendations},
          lessons_learned = ${next.lessonsLearned},
          updated_at = now()
        WHERE id = ${input.thesisId}
      `;
      if (revokeRelease) {
        await recordReleaseWithdrawal(txSql, input.thesisId, reviewer.id, "Public access withdrawn because release evidence changed.", thesis, "accepted", criticalEdits);
      }

      if (next.normalizedAuthors) {
        await txSql`DELETE FROM ${txSql(getSchoolTableIdentifier("thesis_authors"))} WHERE thesis_id = ${input.thesisId}`;
        for (const author of next.normalizedAuthors) {
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_authors"))} (
              thesis_id, user_id, display_name, contribution_role, sort_order
            )
            VALUES (
              ${input.thesisId},
              ${author.user_id},
              ${author.display_name},
              ${author.contribution_role},
              ${author.sort_order}
            )
          `;
        }
      }

      if (next.normalizedTags) {
        await txSql`DELETE FROM ${txSql(getSchoolTableIdentifier("thesis_tags"))} WHERE thesis_id = ${input.thesisId}`;
        for (const tag of next.normalizedTags) {
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_tags"))} (thesis_id, tag)
            VALUES (${input.thesisId}, ${tag})
          `;
        }
      }

      if (editedFieldKeys.length > 0) {
        await txSql`
          UPDATE ${txSql(getSchoolTableIdentifier("thesis_review_comments"))}
          SET
            member_revised_at = now(),
            addressed_at = COALESCE(addressed_at, now()),
            addressed_by_user_id = COALESCE(addressed_by_user_id, ${reviewer.id})
          WHERE thesis_id = ${input.thesisId}
            AND field_key IN ${txSql(editedFieldKeys)}
            AND member_revised_at IS NULL
        `;

        const adminEditComment = `Admin metadata correction: ${correctionReason}`;
        for (const fieldKey of editedFieldKeys) {
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_review_comments"))} (
              thesis_id,
              field_key,
              comment,
              created_by_user_id,
              addressed_at,
              addressed_by_user_id,
              member_revised_at
            )
            VALUES (
              ${input.thesisId},
              ${fieldKey},
              ${adminEditComment},
              ${reviewer.id},
              now(),
              ${reviewer.id},
              now()
            )
          `;
        }
      }

      await txSql`
        INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
          thesis_id, changed_by_user_id, event, change_description, change_details
        )
        VALUES (
          ${input.thesisId},
          ${reviewer.id},
          'metadata_edited',
          ${`Admin metadata correction: ${correctionReason}`},
          ${JSON.stringify({ reason: correctionReason })}::jsonb
        )
      `;
    });

    const refreshed = await loadSchoolReviewBundle(sql, input.thesisId);
    if (!refreshed) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    return ok(refreshed);
  } catch (error) {
    return err(normalizeServiceError(error, "The submission metadata could not be corrected."));
  }
}

export async function adminReplaceSchoolSubmissionPdf(
  input: AdminReplaceSubmissionPdfInput,
): Promise<ServiceResult<ReviewSubmission>> {
  let promotedPdf: PromotedSchoolPdf | null = null;
  let replacedOldStorageKey: string | null = null;

  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School review is not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    const correctionReason = input.correctionReason?.trim() ?? "";
    if (correctionReason.length > 500) {
      return err(makeError("VALIDATION_FAILED", "The correction reason must be 500 characters or fewer."));
    }

    const reviewer = await requireRole(["admin"]);

    if (!(input.file instanceof File)) {
      return err(makeError("VALIDATION_FAILED", "A PDF file is required."));
    }
    const fileError = await validateThesisPdf(input.file);
    if (fileError) {
      return err(makeError("VALIDATION_FAILED", fileError));
    }

    try {
      promotedPdf = await stageAndPromoteSchoolPdf(input.file);
    } catch (fileErr) {
      console.error("[school-review] Admin PDF write failed", {
        thesisId: input.thesisId,
        code: fileErr instanceof SchoolPdfError ? fileErr.code : "IO_ERROR",
      });
      return err(makeError("DATABASE_ERROR", "The replacement PDF could not be saved."));
    }

    const sql = getSchoolWritePool();
    try {
      await sql.begin(async (tx) => {
        const txSql = tx as unknown as ReturnType<typeof postgres>;
        const [thesis] = await txSql<SchoolThesisReviewRow[]>`
          SELECT id, ${releaseColumns(txSql)} review_status, study_type, conference, deployment_link
          FROM ${txSql(getSchoolTableIdentifier("theses"))}
          WHERE id = ${input.thesisId}
          FOR UPDATE
        `;

        if (!thesis) {
          throw makeError("NOT_FOUND", "Thesis not found.");
        }
        if (thesis.review_status === "trashed") {
          throw makeError("FORBIDDEN", "Restore a trashed submission before replacing its PDF.");
        }

        const [existingPrimary] = await txSql<{ id: number | string; storage_key: string }[]>`
          SELECT id, storage_key
          FROM ${txSql(getSchoolTableIdentifier("thesis_files"))}
          WHERE thesis_id = ${input.thesisId}
            AND is_primary = true
            AND content_type = 'application/pdf'
          LIMIT 1
        `;

        if (existingPrimary) {
          replacedOldStorageKey = existingPrimary.storage_key;
          await txSql`
            UPDATE ${txSql(getSchoolTableIdentifier("thesis_files"))}
            SET is_primary = false
            WHERE thesis_id = ${input.thesisId}
              AND is_primary = true
          `;
        }

        await txSql`
          INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_files"))} (
            thesis_id, storage_key, content_type, byte_size, checksum_sha256, is_primary
          )
          VALUES (
            ${input.thesisId},
            ${promotedPdf!.storageKey},
            ${THESIS_PDF_MIME_TYPE},
            ${promotedPdf!.byteSize},
            ${promotedPdf!.checksumSha256},
            true
          )
        `;

        await txSql`
          UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
          SET ${hasPublicRelease(thesis) ? txSql`public_released_at = NULL, public_released_by = NULL,` : txSql``} updated_at = now()
          WHERE id = ${input.thesisId}
        `;
        if (hasPublicRelease(thesis)) {
          await recordReleaseWithdrawal(txSql, input.thesisId, reviewer.id, "Public access withdrawn because the primary PDF changed.", thesis);
        }

        await txSql`
          UPDATE ${txSql(getSchoolTableIdentifier("thesis_review_comments"))}
          SET
            member_revised_at = now(),
            addressed_at = COALESCE(addressed_at, now()),
            addressed_by_user_id = COALESCE(addressed_by_user_id, ${reviewer.id})
          WHERE thesis_id = ${input.thesisId}
            AND field_key = 'pdf_general'
            AND member_revised_at IS NULL
        `;

        const adminPdfComment = correctionReason
          ? `Admin PDF replacement: ${correctionReason}`
          : existingPrimary
            ? "Admin PDF replacement: Replaced primary PDF."
            : "Admin PDF replacement: Attached primary PDF.";

        await txSql`
          INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_review_comments"))} (
            thesis_id,
            field_key,
            comment,
            created_by_user_id,
            addressed_at,
            addressed_by_user_id,
            member_revised_at
          )
          VALUES (
            ${input.thesisId},
            'pdf_general',
            ${adminPdfComment},
            ${reviewer.id},
            now(),
            ${reviewer.id},
            now()
          )
        `;

        await txSql`
          INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
            thesis_id, changed_by_user_id, event, change_description, change_details
          )
          VALUES (
            ${input.thesisId},
            ${reviewer.id},
            'pdf_replaced',
            ${correctionReason
              ? `Administrator replaced the primary PDF: ${correctionReason}`
              : existingPrimary
                ? "Administrator replaced the primary PDF."
                : "Administrator attached a primary PDF."},
            ${JSON.stringify({
              had_previous_pdf: Boolean(existingPrimary),
              correction_reason: correctionReason || null,
            })}::jsonb
          )
        `;
      });
    } catch (txError) {
      if (promotedPdf) {
        const cleanupCode = await removePromotedSchoolPdf(promotedPdf.storageKey);
        if (cleanupCode) {
          console.error("[school-review] Failed rollback cleanup for admin replacement PDF", {
            thesisId: input.thesisId,
            storageKey: promotedPdf.storageKey,
            cleanupCode,
          });
        }
      }
      return err(normalizeServiceError(txError, "The replacement PDF could not be saved."));
    }

    if (replacedOldStorageKey) {
      const oldCleanupCode = await removePromotedSchoolPdf(replacedOldStorageKey);
      if (oldCleanupCode) {
        console.error("[school-review] Old PDF cleanup after admin replacement needs reconciliation", {
          thesisId: input.thesisId,
          storageKey: replacedOldStorageKey,
          oldCleanupCode,
        });
      }
    }

    const refreshed = await loadSchoolReviewBundle(sql, input.thesisId);
    if (!refreshed) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    return ok(refreshed);
  } catch (error) {
    return err(normalizeServiceError(error, "The replacement PDF could not be saved."));
  }
}

export async function getOwnSchoolSubmissionForCorrection(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School submissions are not enabled."));
    }
    if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    const user = await requireSession();
    const sql = getSchoolWritePool();
    const submission = await loadSchoolReviewBundle(sql, thesisId);
    if (!submission || submission.submittedByUserId !== user.id) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }

    return ok(submission);
  } catch (error) {
    return err(normalizeServiceError(error, "Your submission could not be loaded."));
  }
}

export async function saveFlaggedSchoolSubmissionCorrection(input: {
  thesisId: number;
  values: Partial<SubmitThesisInput>;
  file?: File | null;
}): Promise<ServiceResult<ReviewSubmission>> {
  let promotedPdf: PromotedSchoolPdf | null = null;
  let replacedOldStorageKey: string | null = null;

  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School submissions are not enabled."));
    }
    if (!Number.isSafeInteger(input.thesisId) || input.thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    const user = await requireSession();
    if (input.file) {
      const fileError = await validateThesisPdf(input.file);
      if (fileError) {
        return err(makeError("VALIDATION_FAILED", fileError));
      }
      try {
        promotedPdf = await stageAndPromoteSchoolPdf(input.file);
      } catch (fileErr) {
        console.error("[school-review] Corrected PDF write failed", {
          thesisId: input.thesisId,
          code: fileErr instanceof SchoolPdfError ? fileErr.code : "IO_ERROR",
        });
        return err(makeError("DATABASE_ERROR", "The corrected PDF could not be saved."));
      }
    }

    const sql = getSchoolWritePool();
    try {
      await sql.begin(async (tx) => {
        const txSql = tx as unknown as ReturnType<typeof postgres>;
        const [thesis] = await txSql<SchoolThesisReviewRow[]>`
          SELECT
            id,
            title,
            abstract,
            year,
            department,
            research_area,
            review_status,
            project_progress,
            proposal_approved_on::text AS proposal_approved_on,
            ${releaseColumns(txSql)}
            publication_date::text AS publication_date,
            publication_link,
            deployment_link,
            conference,
            recommendations,
            lessons_learned,
            submitted_by_user_id,
            created_at::text AS created_at,
            study_type
          FROM ${txSql(getSchoolTableIdentifier("theses"))}
          WHERE id = ${input.thesisId}
          FOR UPDATE
        `;

        if (!thesis) {
          throw makeError("NOT_FOUND", "Thesis not found.");
        }
        if (thesis.submitted_by_user_id !== user.id) {
          throw makeError("FORBIDDEN", "You are not the owner of this thesis.");
        }
        if (thesis.review_status !== "flagged") {
          throw makeError("FORBIDDEN", "Only flagged submissions can be edited by owners.");
        }

        const [existingPrimary] = await txSql<{ id: number | string; storage_key: string }[]>`
          SELECT id, storage_key
          FROM ${txSql(getSchoolTableIdentifier("thesis_files"))}
          WHERE thesis_id = ${input.thesisId}
            AND is_primary = true
            AND content_type = 'application/pdf'
          LIMIT 1
        `;

        const validated = validateAndMergeMetadata(
          thesis,
          input.values,
          false,
          Boolean(promotedPdf) || Boolean(existingPrimary),
        );
        if ("error" in validated) {
          throw makeError("VALIDATION_FAILED", validated.error ?? "Invalid submission changes.");
        }

        const next = validated.data;
        await txSql`
          UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
          SET
            title = ${next.title},
            abstract = ${next.abstract},
            department = ${next.department},
            year = ${next.year},
            research_area = ${next.researchArea},
            study_type = ${next.studyType},
            project_progress = ${next.projectProgress},
            proposal_approved_on = ${next.proposalApprovedOn},
            ${isSchoolPublicReleaseEnabled() ? txSql`completed_on = ${next.completedOn}, conference_presented_on = ${next.conferencePresentedOn},` : txSql``}
            publication_date = ${next.publicationDate},
            publication_link = ${next.publicationLink},
            deployment_link = ${next.deploymentLink},
            conference = ${next.conference},
            recommendations = ${next.recommendations},
            lessons_learned = ${next.lessonsLearned},
            updated_at = now()
          WHERE id = ${input.thesisId}
        `;

        if (next.normalizedAuthors) {
          await txSql`DELETE FROM ${txSql(getSchoolTableIdentifier("thesis_authors"))} WHERE thesis_id = ${input.thesisId}`;
          for (const author of next.normalizedAuthors) {
            await txSql`
              INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_authors"))} (
                thesis_id, user_id, display_name, contribution_role, sort_order
              )
              VALUES (
                ${input.thesisId},
                ${author.user_id},
                ${author.display_name},
                ${author.contribution_role},
                ${author.sort_order}
              )
            `;
          }
        }

        if (next.normalizedTags) {
          await txSql`DELETE FROM ${txSql(getSchoolTableIdentifier("thesis_tags"))} WHERE thesis_id = ${input.thesisId}`;
          for (const tag of next.normalizedTags) {
            await txSql`
              INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_tags"))} (thesis_id, tag)
              VALUES (${input.thesisId}, ${tag})
            `;
          }
        }

        if (promotedPdf) {
          if (existingPrimary) {
            replacedOldStorageKey = existingPrimary.storage_key;
            await txSql`
              UPDATE ${txSql(getSchoolTableIdentifier("thesis_files"))}
              SET is_primary = false
              WHERE thesis_id = ${input.thesisId}
                AND is_primary = true
            `;
          }
          await txSql`
            INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_files"))} (
              thesis_id, storage_key, content_type, byte_size, checksum_sha256, is_primary
            )
            VALUES (
              ${input.thesisId},
              ${promotedPdf.storageKey},
              ${THESIS_PDF_MIME_TYPE},
              ${promotedPdf.byteSize},
              ${promotedPdf.checksumSha256},
              true
            )
          `;
        }

        const revisedKeys = getRevisedFieldKeys(input.values, Boolean(promotedPdf));
        if (revisedKeys.length > 0) {
          await txSql`
            UPDATE ${txSql(getSchoolTableIdentifier("thesis_review_comments"))}
            SET
              member_revised_at = now(),
              addressed_at = COALESCE(addressed_at, now()),
              addressed_by_user_id = COALESCE(addressed_by_user_id, ${user.id})
            WHERE thesis_id = ${input.thesisId}
              AND field_key IN ${txSql(revisedKeys)}
              AND member_revised_at IS NULL
          `;
        }

        await txSql`
          INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
            thesis_id, changed_by_user_id, event, change_description, change_details
          )
          VALUES (
            ${input.thesisId},
            ${user.id},
            ${promotedPdf ? "pdf_replaced" : "metadata_edited"},
            ${promotedPdf ? "Owner saved correction with a replacement PDF." : "Owner saved flagged submission corrections."},
            ${JSON.stringify({ revised_fields: revisedKeys })}::jsonb
          )
        `;
      });
    } catch (txError) {
      if (promotedPdf) {
        const cleanupCode = await removePromotedSchoolPdf(promotedPdf.storageKey);
        if (cleanupCode) {
          console.error("[school-review] Failed rollback cleanup for corrected PDF", {
            thesisId: input.thesisId,
            storageKey: promotedPdf.storageKey,
            cleanupCode,
          });
        }
      }
      console.error("[school-review] Save correction failed", {
        thesisId: input.thesisId,
        code: sanitizeDbErrorCode(txError),
      });
      return err(normalizeServiceError(txError, "Your correction could not be saved."));
    }

    if (replacedOldStorageKey) {
      const oldCleanupCode = await removePromotedSchoolPdf(replacedOldStorageKey);
      if (oldCleanupCode) {
        console.error("[school-review] Old PDF cleanup after replacement needs reconciliation", {
          thesisId: input.thesisId,
          storageKey: replacedOldStorageKey,
          oldCleanupCode,
        });
      }
    }

    const refreshed = await loadSchoolReviewBundle(sql, input.thesisId);
    if (!refreshed) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    return ok(refreshed);
  } catch (error) {
    return err(normalizeServiceError(error, "Your correction could not be saved."));
  }
}

export async function resubmitFlaggedSchoolSubmission(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    if (!(await isSchoolThesisUploadEnabled())) {
      return err(makeError("NOT_FOUND", "School submissions are not enabled."));
    }
    if (!Number.isSafeInteger(thesisId) || thesisId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid thesis id is required."));
    }

    const user = await requireSession();
    const sql = getSchoolWritePool();

    await sql.begin(async (tx) => {
      const txSql = tx as unknown as ReturnType<typeof postgres>;
      const [thesis] = await txSql<SchoolThesisReviewRow[]>`
        SELECT
          id,
          title,
          abstract,
          year,
          department,
          research_area,
          review_status,
          project_progress,
          proposal_approved_on::text AS proposal_approved_on,
          ${releaseColumns(txSql)}
          publication_date::text AS publication_date,
          publication_link,
          deployment_link,
          conference,
          recommendations,
          lessons_learned,
          submitted_by_user_id,
          created_at::text AS created_at,
          study_type
        FROM ${txSql(getSchoolTableIdentifier("theses"))}
        WHERE id = ${thesisId}
        FOR UPDATE
      `;

      if (!thesis) {
        throw makeError("NOT_FOUND", "Thesis not found.");
      }
      if (thesis.submitted_by_user_id !== user.id) {
        throw makeError("FORBIDDEN", "You are not the owner of this thesis.");
      }
      if (thesis.review_status !== "flagged") {
        throw makeError("FORBIDDEN", "Only flagged submissions can be resubmitted.");
      }

      const [primaryFile] = await txSql<{ id: number | string }[]>`
        SELECT id
        FROM ${txSql(getSchoolTableIdentifier("thesis_files"))}
        WHERE thesis_id = ${thesisId}
          AND is_primary = true
          AND content_type = 'application/pdf'
        LIMIT 1
      `;

      const validated = validateAndMergeMetadata(
        thesis,
        {},
        false,
        Boolean(primaryFile),
      );
      if ("error" in validated) {
        throw makeError("VALIDATION_FAILED", validated.error ?? "Submission is incomplete.");
      }

      await txSql`
        UPDATE ${txSql(getSchoolTableIdentifier("theses"))}
        SET review_status = 'for_review',
            updated_at = now()
        WHERE id = ${thesisId}
      `;

      await txSql`
        INSERT INTO ${txSql(getSchoolTableIdentifier("thesis_audits"))} (
          thesis_id, changed_by_user_id, event, change_description
        )
        VALUES (
          ${thesisId},
          ${user.id},
          'resubmitted',
          'Owner resubmitted corrected thesis for review.'
        )
      `;
    });

    const refreshed = await loadSchoolReviewBundle(sql, thesisId);
    if (!refreshed) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    return ok(refreshed);
  } catch (error) {
    return err(normalizeServiceError(error, "Your submission could not be resubmitted."));
  }
}
