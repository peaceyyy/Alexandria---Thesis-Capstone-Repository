"use server";

import { createClient } from "../supabase/server";
import { createAdminClient } from "../supabase/admin";
import {
  removeThesisFileFromStorage,
  removeTeaserThumbnailFromStaging,
  promoteTeaserThumbnailToPublic,
  removePublicTeaserThumbnail,
  uploadAdminThesisPdfToStorage,
  uploadTeaserThumbnailToStaging,
  uploadAdminTeaserThumbnailToStaging,
  uploadThesisFileToStorage,
} from "../upload/storage-helper";
import {
  THESIS_PDF_MIME_TYPE,
  validateTeaserThumbnail,
  validateThesisPdf,
} from "../upload/file-validation";
import { isDepartment } from "../domain/departments";
import { getProgressRequirementErrors, isProjectProgress, type ProjectProgress } from "../domain/progress-policy";
import { getDirectlyEditedReviewFieldKeys } from "../review/correction-state";
import {
  isResearchAreaId,
  isSerializedResearchAreaIds,
} from "../domain/research-areas";
import { requireOwnership, requireRole, requireSession } from "./_guards";
import {
  err,
  makeError,
  normalizeServiceError,
  ok,
} from "./result";
import type {
  AddReviewCommentInput,
  AdminReplaceSubmissionPdfInput,
  AdminUpdateSubmissionMetadataInput,
  DeleteReviewCommentInput,
  MySubmissionListItem,
  OwnSubmissionListParams,
  ReviewAuditEvent,
  ReviewAuditEventType,
  ReviewComment,
  ReviewFieldKey,
  ReviewSearchScope,
  ReviewStatus,
  ReviewSubmission,
  ReviewSubmissionListItem,
  ReviewSubmissionListParams,
  ServiceError,
  ServiceResult,
  SetReviewStatusInput,
  StudyType,
  SubmitThesisInput,
  ThesisAuthor,
  ThesisAuthorInput,
  UpdateFlaggedSubmissionInput,
  ReplaceTeaserThumbnailInput,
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
const REVIEW_STATUSES: ReviewStatus[] = [
  "for_review",
  "flagged",
  "accepted",
  "trashed",
];
const REVIEW_SEARCH_SCOPES: ReviewSearchScope[] = ["title", "author"];
const STUDY_TYPES: StudyType[] = ["thesis", "capstone"];
const AUDIT_EVENTS: ReviewAuditEventType[] = [
  "submitted",
  "comment_added",
  "comment_addressed",
  "status_changed",
  "metadata_edited",
  "pdf_replaced",
  "resubmitted",
];
const APPLICATION_TIME_ZONE = "Asia/Manila";
const ISO_CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const REVIEW_LIST_SELECT = `
  id,
  title,
  abstract,
  year,
  department,
  research_area,
  review_status,
  project_progress,
  proposal_approved_on,
  publication_date,
  publication_link,
  conference,
  recommendations,
  lessons_learned,
  submitted_by_user_id,
  created_at,
  updated_at,
  study_type,
  deployment_link
`;

type ThesisRow = {
  id: number;
  title: string;
  abstract: string | null;
  year: number;
  department: string;
  research_area: string | null;
  review_status: ReviewStatus;
  project_progress: ProjectProgress;
  proposal_approved_on: string | null;
  publication_date: string | null;
  publication_link: string | null;
  conference: string | null;
  recommendations: string | null;
  lessons_learned: string | null;
  submitted_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  study_type: StudyType;
  deployment_link: string | null;
};

type AuthorRow = {
  id: number;
  thesis_id: number;
  user_id: string | null;
  display_name: string;
  contribution_role: "author" | "adviser";
  sort_order: number | null;
};

type TagRow = {
  thesis_id: number;
  tag: string;
};

type FileRow = {
  thesis_id: number;
  storage_path: string | null;
  file_type: string | null;
  is_primary: boolean;
};

type CommentRow = {
  id: number;
  thesis_id: number;
  field_key: ReviewFieldKey;
  comment: string;
  created_by_user_id: string;
  addressed_at: string | null;
  addressed_by_user_id: string | null;
  member_revised_at: string | null;
  created_at: string;
};

type AuditRow = {
  id: number;
  thesis_id: number;
  changed_by_user_id: string;
  event: ReviewAuditEventType | null;
  change_description: string | null;
  updated_at: string;
};
type TeaserMediaRow = {
  thesis_id: number;
  staging_storage_path: string;
  published_storage_path: string | null;
  mime_type: string;
};

type ReviewSearchMatchRow = {
  thesis_id: number;
  total_count: number | string;
};

type UserNameRow = {
  id: string;
  profile_name: string | null;
  email: string | null;
};

function normalizedPage(value?: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return 1;
  }

  return value;
}

function normalizedLimit(value?: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return DEFAULT_PAGE_SIZE;
  }

  return Math.min(value, MAX_PAGE_SIZE);
}

function isPositiveInteger(value: number) {
  return Number.isInteger(value) && value > 0;
}

function isReviewStatus(value: unknown): value is ReviewStatus {
  return typeof value === "string" && REVIEW_STATUSES.includes(value as ReviewStatus);
}

function isReviewSearchScope(value: unknown): value is ReviewSearchScope {
  return typeof value === "string" && REVIEW_SEARCH_SCOPES.includes(value as ReviewSearchScope);
}

function isReviewField(value: unknown): value is ReviewFieldKey {
  return typeof value === "string" && REVIEWABLE_FIELDS.includes(value as ReviewFieldKey);
}

function isStudyType(value: unknown): value is StudyType {
  return typeof value === "string" && STUDY_TYPES.includes(value as StudyType);
}

function getCurrentCalendarDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APPLICATION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${values.year}-${values.month}-${values.day}`;
}

function isValidCalendarDate(value: string) {
  const match = ISO_CALENDAR_DATE.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);

  return (
    year >= 1 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function uniqueStrings(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function getStorageFileName(storagePath: string | null) {
  if (!storagePath) {
    return "Thesis PDF";
  }

  return storagePath.split("/").filter(Boolean).at(-1) ?? "Thesis PDF";
}

function fallbackAuditEvent(value: ReviewAuditEventType | null): ReviewAuditEventType {
  return value && AUDIT_EVENTS.includes(value) ? value : "status_changed";
}

type SupabaseMutationError = {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
};

function isSupabaseMutationError(value: unknown): value is SupabaseMutationError {
  return Boolean(
    value
      && typeof value === "object"
      && "message" in value
      && typeof (value as SupabaseMutationError).message === "string",
  );
}

function mutationError(error: unknown, fallbackMessage: string): ServiceError {
  if (!isSupabaseMutationError(error)) {
    return makeError("SUPABASE_ERROR", fallbackMessage);
  }

  const safeMessages = new Set([
    "An active administrator or moderator account is required",
    "An active authenticated user profile is required",
    "An active member account is required",
    "A review comment is required",
    "That review field cannot be commented on",
    "Thesis was not found",
    "Comments can only be added while a submission is under review",
    "That review status transition is not allowed",
    "Submission changes must be an object",
    "You are not the owner of this thesis",
    "Only flagged submissions can be edited by members",
    "Publication date is required",
    "Publication date cannot be later than today",
    "Study type must be thesis or capstone",
    "At least one thesis author is required",
    "Every thesis author requires a display name",
    "Contribution role must be author or adviser",
    "At least one tag is required",
    "Only flagged submissions can have addressed comments",
    "Review comment was not found",
    "Save a change to this field before marking the comment addressed",
    "Only flagged submissions can replace their PDF",
    "Thesis file type must be application/pdf",
    "The uploaded file path must belong to the authenticated user",
    "The uploaded thesis PDF was not found in Storage",
    "Only flagged submissions can be resubmitted",
  ]);
  const message = error.message || fallbackMessage;

  console.error("[review-service] Supabase mutation failed", {
    code: error.code,
    message,
    details: error.details,
    hint: error.hint,
  });

  if (error.code === "P0002") {
    return makeError("NOT_FOUND", safeMessages.has(message) ? message : fallbackMessage);
  }

  if (error.code === "42501") {
    return makeError("FORBIDDEN", safeMessages.has(message) ? message : fallbackMessage);
  }

  if (error.code === "22023") {
    return makeError("VALIDATION_FAILED", safeMessages.has(message) ? message : fallbackMessage);
  }

  return makeError(
    "SUPABASE_ERROR",
    safeMessages.has(message) ? message : fallbackMessage,
    error.code ? { supabase_code: error.code } : undefined,
  );
}

function hasSchemaCacheReference(error: unknown, reference: string) {
  if (!isSupabaseMutationError(error)) {
    return false;
  }

  return (
    ["PGRST204", "PGRST205"].includes(error.code ?? "")
    && typeof error.message === "string"
    && error.message.toLowerCase().includes(reference.toLowerCase())
  );
}

function isMissingReviewRpc(error: unknown, functionName: string) {
  return Boolean(
    isSupabaseMutationError(error)
    && error.code === "PGRST202"
    && error.message?.includes(functionName),
  );
}

function isMissingReviewCommentsTable(error: unknown) {
  return Boolean(
    isSupabaseMutationError(error)
    && (
      error.code === "42P01"
      || hasSchemaCacheReference(error, "thesis_review_comments")
    ),
  );
}

function isMissingAuditEventColumn(error: unknown) {
  return Boolean(
    isSupabaseMutationError(error)
    && (
      error.code === "42703"
      || hasSchemaCacheReference(error, "event")
    ),
  );
}

function validateThesisId(thesisId: number): ServiceError | null {
  if (!isPositiveInteger(thesisId)) {
    return makeError("VALIDATION_FAILED", "A valid thesis id is required.");
  }
  return null;
}

function validateAuthorInput(authors: ThesisAuthorInput[]) {
  if (!Array.isArray(authors) || authors.length === 0) {
    return makeError("VALIDATION_FAILED", "At least one thesis author is required.");
  }

  if (
    authors.some((author) =>
      !author
      || typeof author.display_name !== "string"
      || !author.display_name.trim()
      || !["author", "adviser"].includes(author.contribution_role)
      || typeof author.sort_order !== "number"
      || !Number.isInteger(author.sort_order)
    )
  ) {
    return makeError("VALIDATION_FAILED", "Every thesis author must have a name, role, and order.");
  }

  return null;
}

function validateTags(tags: string[]) {
  if (!Array.isArray(tags) || tags.length === 0 || tags.some((tag) => !tag.trim())) {
    return makeError("VALIDATION_FAILED", "At least one tag is required.");
  }

  return null;
}

function buildUpdatePayload(values: Partial<SubmitThesisInput>) {
  const payload: Record<string, unknown> = {};
  const allowedTextFields = [
    "title",
    "abstract",
    "department",
    "research_area",
    "project_progress",
    "proposal_approved_on",
    "publication_date",
    "publication_link",
    "deployment_link",
    "conference",
    "recommendations",
    "lessons_learned",
  ] as const;

  for (const key of allowedTextFields) {
    const value = values[key];
    if (typeof value === "string") {
      payload[key] = value;
    }
  }

  if (values.study_type !== undefined) {
    payload.study_type = values.study_type;
  }

  if (values.project_progress !== undefined) {
    payload.project_progress = values.project_progress;
  }

  if (values.authors !== undefined) {
    payload.authors = values.authors.map((author) => ({
      user_id: author.user_id,
      display_name: author.display_name,
      contribution_role: author.contribution_role,
      sort_order: author.sort_order,
    }));
  }

  if (values.tags !== undefined) {
    payload.tags = values.tags;
  }

  return payload;
}

function validateUpdatePayload(values: Partial<SubmitThesisInput>) {
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return makeError("VALIDATION_FAILED", "Submission changes are required.");
  }

  if (values.study_type !== undefined && !isStudyType(values.study_type)) {
    return makeError("VALIDATION_FAILED", "Study type must be thesis or capstone.");
  }

  if (values.project_progress !== undefined && !isProjectProgress(values.project_progress)) {
    return makeError("VALIDATION_FAILED", "Progress must be work in progress or completed.");
  }

  if (values.proposal_approved_on !== undefined && (
    !isValidCalendarDate(values.proposal_approved_on)
    || values.proposal_approved_on > getCurrentCalendarDate()
  )) {
    return makeError("VALIDATION_FAILED", "Proposal approval date must be valid and cannot be later than today.");
  }

  if (
    values.deployment_link !== undefined
    && values.deployment_link !== ""
    && !/^https?:\/\//i.test(values.deployment_link)
  ) {
    return makeError("VALIDATION_FAILED", "Deployment links must use http:// or https://.");
  }

  if (values.study_type === "thesis" && values.deployment_link) {
    return makeError("VALIDATION_FAILED", "Only capstones may include a deployment link.");
  }

  if (values.department !== undefined && !isDepartment(values.department)) {
    return makeError("VALIDATION_FAILED", "Department must be CS, IT, or IS.");
  }

  if (
    values.research_area !== undefined
    && !isSerializedResearchAreaIds(values.research_area)
  ) {
    return makeError(
      "VALIDATION_FAILED",
      "Select at least one supported research area.",
    );
  }

  if (values.publication_date !== undefined) {
    if (
      !isValidCalendarDate(values.publication_date)
      || values.publication_date > getCurrentCalendarDate()
    ) {
      return makeError("VALIDATION_FAILED", "Publication date must be valid and cannot be later than today.");
    }
  }

  if (values.authors !== undefined) {
    const authorsError = validateAuthorInput(values.authors);
    if (authorsError) {
      return authorsError;
    }
  }

  if (values.tags !== undefined) {
    const tagsError = validateTags(values.tags);
    if (tagsError) {
      return tagsError;
    }
  }

  if (Object.keys(buildUpdatePayload(values)).length === 0) {
    return makeError("VALIDATION_FAILED", "At least one editable field is required.");
  }

  return null;
}

async function loadUserNames(userIds: string[]) {
  const uniqueIds = uniqueStrings(userIds);
  if (uniqueIds.length === 0) {
    return new Map<string, string>();
  }

  // Review comments are already RLS-filtered for the current viewer. Resolve only
  // those visible authors with the server client because members cannot read staff profiles.
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("users")
    .select("id, profile_name")
    .in("id", uniqueIds);

  if (error) {
    return new Map<string, string>();
  }

  return new Map(
    ((data ?? []) as UserNameRow[]).map((user) => [
      user.id,
      user.profile_name || "Unknown user",
    ]),
  );
}

async function loadThesisBundle(
  thesisId: number,
  expectedOwnerId?: string,
): Promise<{
  thesis: ThesisRow;
  authors: AuthorRow[];
  tags: TagRow[];
  primaryFile: FileRow | null;
  teaser: TeaserMediaRow | null;
  comments: CommentRow[];
  audits: AuditRow[];
}> {
  const supabase = await createClient();
  const thesisQuery = supabase
    .from("theses")
    .select(`
      id,
      title,
      abstract,
      year,
      department,
      research_area,
      review_status,
      project_progress,
      proposal_approved_on,
      publication_date,
      publication_link,
      conference,
      recommendations,
      lessons_learned,
      submitted_by_user_id,
      created_at,
      updated_at,
      study_type,
      deployment_link
    `)
    .eq("id", thesisId);
  const { data: thesis, error: thesisError } = expectedOwnerId
    ? await thesisQuery
        .eq("submitted_by_user_id", expectedOwnerId)
        .single()
    : await thesisQuery.single();

  if (thesisError || !thesis) {
    throw makeError("NOT_FOUND", "Thesis not found.");
  }

  const [
    authorsResult,
    tagsResult,
    filesResult,
    teaserResult,
    commentsResult,
    initialAuditsResult,
  ] = await Promise.all([
    supabase
      .from("thesis_authors")
      .select("id, thesis_id, user_id, display_name, contribution_role, sort_order")
      .eq("thesis_id", thesisId)
      .order("contribution_role", { ascending: true })
      .order("sort_order", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true }),
    supabase
      .from("thesis_tags")
      .select("thesis_id, tag")
      .eq("thesis_id", thesisId)
      .order("tag", { ascending: true }),
    supabase
      .from("thesis_files")
      .select("thesis_id, storage_path, file_type, is_primary")
      .eq("thesis_id", thesisId)
      .eq("is_primary", true)
      .limit(1),
    supabase
      .from("thesis_media")
      .select("thesis_id, staging_storage_path, published_storage_path, mime_type")
      .eq("thesis_id", thesisId)
      .eq("asset_kind", "teaser_thumbnail")
      .limit(1),
    supabase
      .from("thesis_review_comments")
      .select(`
        id,
        thesis_id,
        field_key,
        comment,
        created_by_user_id,
        addressed_at,
        addressed_by_user_id,
        member_revised_at,
        created_at
      `)
      .eq("thesis_id", thesisId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("thesis_audits")
      .select("id, thesis_id, changed_by_user_id, event, change_description, updated_at")
      .eq("thesis_id", thesisId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false }),
  ]);

  let auditData: AuditRow[] = (initialAuditsResult.data ?? []) as AuditRow[];
  let auditError = initialAuditsResult.error;

  if (isMissingAuditEventColumn(auditError)) {
    const fallbackAuditsResult = await supabase
      .from("thesis_audits")
      .select("id, thesis_id, changed_by_user_id, change_description, updated_at")
      .eq("thesis_id", thesisId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false });

    auditData = (fallbackAuditsResult.data ?? []).map((audit) => ({
      ...audit,
      event: null,
    }));
    auditError = fallbackAuditsResult.error;
  }

  const firstError = [
    authorsResult.error,
    tagsResult.error,
    filesResult.error,
    teaserResult.error,
    isMissingReviewCommentsTable(commentsResult.error)
      ? null
      : commentsResult.error,
    auditError,
  ].find(Boolean);

  if (firstError) {
    throw makeError("SUPABASE_ERROR", "Review submission data could not be loaded.");
  }

  return {
    thesis: thesis as ThesisRow,
    authors: (authorsResult.data ?? []) as AuthorRow[],
    tags: (tagsResult.data ?? []) as TagRow[],
    primaryFile: ((filesResult.data ?? []) as FileRow[])[0] ?? null,
    teaser: ((teaserResult.data ?? []) as TeaserMediaRow[])[0] ?? null,
    comments: isMissingReviewCommentsTable(commentsResult.error)
      ? []
      : (commentsResult.data ?? []) as CommentRow[],
    audits: auditData,
  };
}

async function loadReviewSubmission(
  thesisId: number,
  expectedOwnerId?: string,
): Promise<ReviewSubmission> {
  const bundle = await loadThesisBundle(thesisId, expectedOwnerId);
  const userNames = await loadUserNames([
    ...bundle.comments.map((comment) => comment.created_by_user_id),
    ...bundle.audits.map((audit) => audit.changed_by_user_id),
  ]);

  const comments: ReviewComment[] = bundle.comments.map((comment) => ({
    id: comment.id,
    thesisId: comment.thesis_id,
    fieldKey: comment.field_key,
    comment: comment.comment,
    createdByUserId: comment.created_by_user_id,
    createdByName: userNames.get(comment.created_by_user_id) ?? "Unknown user",
    createdAt: comment.created_at,
    addressedAt: comment.addressed_at,
    addressedByUserId: comment.addressed_by_user_id,
    memberRevisedAt: comment.member_revised_at,
  }));

  const audits: ReviewAuditEvent[] = bundle.audits.map((audit) => ({
    id: audit.id,
    thesisId: audit.thesis_id,
    event: fallbackAuditEvent(audit.event),
    description: audit.change_description || "Thesis activity recorded.",
    createdByName: userNames.get(audit.changed_by_user_id) ?? "Unknown user",
    createdAt: audit.updated_at,
  }));

  return {
    id: bundle.thesis.id,
    title: bundle.thesis.title,
    authors: bundle.authors
      .filter((author) => author.contribution_role === "author")
      .map((author) => author.display_name),
    advisers: bundle.authors
      .filter((author) => author.contribution_role === "adviser")
      .map((author) => author.display_name),
    contributorEntries: bundle.authors.map((author): ThesisAuthor => ({
      id: author.id,
      user_id: author.user_id,
      display_name: author.display_name,
      contribution_role: author.contribution_role,
      sort_order: author.sort_order,
    })),
    department: bundle.thesis.department,
    studyType: bundle.thesis.study_type,
    projectProgress: bundle.thesis.project_progress,
    proposalApprovedOn: bundle.thesis.proposal_approved_on,
    publicationDate: bundle.thesis.publication_date ?? "",
    publicationLink: bundle.thesis.publication_link,
    deploymentLink: bundle.thesis.deployment_link,
    conference: bundle.thesis.conference,
    researchArea: bundle.thesis.research_area,
    tags: bundle.tags.map((tag) => tag.tag),
    abstract: bundle.thesis.abstract ?? "",
    recommendations: bundle.thesis.recommendations,
    lessonsLearned: bundle.thesis.lessons_learned,
    submittedAt: bundle.thesis.created_at,
    submittedByUserId: bundle.thesis.submitted_by_user_id,
    reviewStatus: bundle.thesis.review_status,
    primaryFile: bundle.primaryFile
      ? {
          fileName: getStorageFileName(bundle.primaryFile.storage_path),
          fileSize: null,
          pdfUrl: `/api/theses/${bundle.thesis.id}/file`,
        }
      : null,
    teaserThumbnail: bundle.teaser
      ? {
          fileName: getStorageFileName(bundle.teaser.staging_storage_path),
          previewUrl: `/api/theses/${bundle.thesis.id}/teaser`,
          isPublished: Boolean(bundle.teaser.published_storage_path),
        }
      : null,
    fieldComments: comments,
    auditEvents: audits,
  };
}

function mapListItem(
  thesis: ThesisRow,
  authors: AuthorRow[],
  commentCount: number,
): ReviewSubmissionListItem {
  return {
    id: thesis.id,
    title: thesis.title,
    authors: authors
      .filter((author) => author.thesis_id === thesis.id && author.contribution_role === "author")
      .map((author) => author.display_name),
    department: thesis.department,
    studyType: thesis.study_type,
    submittedAt: thesis.created_at,
    reviewStatus: thesis.review_status,
    year: thesis.year,
    researchArea: thesis.research_area,
    abstractPreview: thesis.abstract ?? "",
    commentCount,
  };
}

async function loadListAuthorsAndCommentCounts(thesisIds: number[]) {
  if (thesisIds.length === 0) {
    return {
      authors: [] as AuthorRow[],
      totalCommentCounts: new Map<number, number>(),
      pendingRevisionCommentCounts: new Map<number, number>(),
    };
  }

  const supabase = await createClient();
  const [authorsResult, commentsResult] = await Promise.all([
    supabase
      .from("thesis_authors")
      .select("id, thesis_id, user_id, display_name, contribution_role, sort_order")
      .in("thesis_id", thesisIds)
      .order("sort_order", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true }),
    supabase
      .from("thesis_review_comments")
      .select("thesis_id, member_revised_at")
      .in("thesis_id", thesisIds),
  ]);

  if (
    authorsResult.error
    || (
      commentsResult.error
      && !isMissingReviewCommentsTable(commentsResult.error)
    )
  ) {
    throw makeError("SUPABASE_ERROR", "Review list data could not be loaded.");
  }

  const totalCommentCounts = new Map<number, number>();
  const pendingRevisionCommentCounts = new Map<number, number>();
  const commentRows = isMissingReviewCommentsTable(commentsResult.error)
    ? []
    : (commentsResult.data ?? []) as Array<{
    thesis_id: number;
    member_revised_at: string | null;
  }>;

  for (const comment of commentRows) {
    totalCommentCounts.set(
      comment.thesis_id,
      (totalCommentCounts.get(comment.thesis_id) ?? 0) + 1,
    );

    if (!comment.member_revised_at) {
      pendingRevisionCommentCounts.set(
        comment.thesis_id,
        (pendingRevisionCommentCounts.get(comment.thesis_id) ?? 0) + 1,
      );
    }
  }

  return {
    authors: (authorsResult.data ?? []) as AuthorRow[],
    totalCommentCounts,
    pendingRevisionCommentCounts,
  };
}

export async function listReviewSubmissions(
  params: ReviewSubmissionListParams = {},
): Promise<ServiceResult<ReviewSubmissionListItem[]>> {
  try {
    const reviewer = await requireRole(["admin", "moderator"]);

    if (params.reviewStatus && !isReviewStatus(params.reviewStatus)) {
      return err(makeError("VALIDATION_FAILED", "A valid review status is required."));
    }
    if (params.reviewStatus === "trashed" && reviewer.role !== "admin") {
      return err(makeError("FORBIDDEN", "Only administrators can view trashed submissions."));
    }
    if (params.department && !isDepartment(params.department)) {
      return err(
        makeError("VALIDATION_FAILED", "Department must be CS, IT, or IS."),
      );
    }
    if (params.researchArea && !isResearchAreaId(params.researchArea)) {
      return err(makeError("VALIDATION_FAILED", "A valid research area is required."));
    }
    if (params.searchScope && !isReviewSearchScope(params.searchScope)) {
      return err(makeError("VALIDATION_FAILED", "A valid search scope is required."));
    }

    const page = normalizedPage(params.page);
    const limit = normalizedLimit(params.limit);
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const supabase = await createClient();
    const searchTerm = params.q?.trim();
    const searchScope = params.searchScope ?? "title";
    let theses: ThesisRow[];
    let totalCount: number;

    if (searchTerm || params.researchArea) {
      const { data: matchesData, error: matchesError } = await supabase.rpc(
        "search_review_submission_ids_v2",
        {
          p_query: searchTerm ?? null,
          p_scope: searchScope,
          p_review_status: params.reviewStatus ?? null,
          p_department: params.department ?? null,
          p_research_area: params.researchArea ?? null,
          p_page: page,
          p_limit: limit,
        },
      );

      if (matchesError) {
        return err(makeError("SUPABASE_ERROR", "Review submissions could not be loaded."));
      }

      const matches = (matchesData ?? []) as ReviewSearchMatchRow[];
      const thesisIds = matches.map((match) => match.thesis_id);
      totalCount = matches.length > 0 ? Number(matches[0].total_count) : 0;

      if (thesisIds.length === 0) {
        return ok([], { total_count: 0, page, limit });
      }

      const { data, error } = await supabase
        .from("theses")
        .select(REVIEW_LIST_SELECT)
        .in("id", thesisIds);

      if (error) {
        return err(makeError("SUPABASE_ERROR", "Review submissions could not be loaded."));
      }

      const thesesById = new Map(
        ((data ?? []) as ThesisRow[]).map((thesis) => [thesis.id, thesis]),
      );
      theses = thesisIds.flatMap((thesisId) => {
        const thesis = thesesById.get(thesisId);
        return thesis ? [thesis] : [];
      });
    } else {
      let query = supabase
        .from("theses")
        .select(REVIEW_LIST_SELECT, { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);

      if (params.reviewStatus) {
        query = query.eq("review_status", params.reviewStatus);
      } else {
        query = query.neq("review_status", "trashed");
      }

      if (params.department) {
        query = query.eq("department", params.department);
      }

      if (searchTerm) {
        query = query.ilike("title", `%${searchTerm}%`);
      }

      const { data, count, error } = await query;
      if (error) {
        return err(makeError("SUPABASE_ERROR", "Review submissions could not be loaded."));
      }

      theses = (data ?? []) as ThesisRow[];
      totalCount = count ?? 0;
    }

    const ids = theses.map((thesis) => thesis.id);
    const { authors, totalCommentCounts } = await loadListAuthorsAndCommentCounts(ids);

    return ok(
      theses.map((thesis) =>
        mapListItem(thesis, authors, totalCommentCounts.get(thesis.id) ?? 0),
      ),
      {
        total_count: totalCount,
        page,
        limit,
      },
    );
  } catch (error) {
    return err(
      normalizeServiceError(error, "Review submissions could not be loaded."),
    );
  }
}

export async function getReviewSubmission(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(thesisId);
    if (validationError) {
      return err(validationError);
    }

    const reviewer = await requireRole(["admin", "moderator"]);
    const submission = await loadReviewSubmission(thesisId);

    if (submission.reviewStatus === "trashed" && reviewer.role !== "admin") {
      return err(makeError("FORBIDDEN", "Only administrators can view trashed submissions."));
    }

    return ok(submission);
  } catch (error) {
    return err(
      normalizeServiceError(error, "Review submission could not be loaded."),
    );
  }
}

export async function addReviewComment(
  input: AddReviewCommentInput,
): Promise<ServiceResult<ReviewComment>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    await requireRole(["admin", "moderator"]);

    if (!isReviewField(input.fieldKey)) {
      return err(makeError("VALIDATION_FAILED", "A valid review field is required."));
    }

    const comment = input.comment.trim();
    if (!comment) {
      return err(makeError("VALIDATION_FAILED", "A review comment is required."));
    }

    const supabase = await createClient();
    const { data: commentId, error: rpcError } = await supabase.rpc(
      "add_review_comment",
      {
        target_thesis_id: input.thesisId,
        target_field_key: input.fieldKey,
        comment_body: comment,
      },
    );

    if (rpcError || !commentId) {
      if (isMissingReviewRpc(rpcError, "add_review_comment")) {
        return err(
          makeError(
            "CONFIGURATION_REQUIRED",
            "Comments are temporarily unavailable while the review system is being updated. Please ask an administrator to complete the update.",
          ),
        );
      }

      return err(mutationError(rpcError, "The review comment could not be added."));
    }

    const submission = await loadReviewSubmission(input.thesisId);
    const createdComment = submission.fieldComments.find((item) => item.id === Number(commentId));
    if (!createdComment) {
      return err(makeError("NOT_FOUND", "The review comment could not be loaded."));
    }

    return ok(createdComment);
  } catch (error) {
    return err(
      normalizeServiceError(error, "The review comment could not be added."),
    );
  }
}

export async function deleteReviewComment(
  input: DeleteReviewCommentInput,
): Promise<ServiceResult<{ id: number; thesisId: number }>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }
    if (!Number.isSafeInteger(input.commentId) || input.commentId < 1) {
      return err(makeError("VALIDATION_FAILED", "A valid comment id is required."));
    }

    const reviewer = await requireRole(["admin", "moderator"]);
    const admin = createAdminClient();

    const { data: thesis, error: thesisError } = await admin
      .from("theses")
      .select("id, review_status, submitted_by_user_id")
      .eq("id", input.thesisId)
      .maybeSingle();

    if (thesisError) {
      return err(mutationError(thesisError, "The thesis could not be loaded."));
    }
    if (!thesis) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }

    if (
      reviewer.role === "moderator" &&
      thesis.submitted_by_user_id === reviewer.id
    ) {
      return err(
        makeError(
          "FORBIDDEN",
          "Moderators cannot review or modify comments on their own submissions.",
        ),
      );
    }

    if (
      thesis.review_status !== "for_review" &&
      thesis.review_status !== "flagged"
    ) {
      return err(
        makeError(
          "VALIDATION_FAILED",
          "Comments can only be removed while a submission is under review or flagged.",
        ),
      );
    }

    const { data: existingComment, error: commentError } = await admin
      .from("thesis_review_comments")
      .select("id, thesis_id, created_by_user_id")
      .eq("id", input.commentId)
      .eq("thesis_id", input.thesisId)
      .maybeSingle();

    if (commentError) {
      return err(mutationError(commentError, "The review comment could not be loaded."));
    }
    if (!existingComment) {
      return err(makeError("NOT_FOUND", "Review comment not found."));
    }

    if (
      reviewer.role !== "admin" &&
      existingComment.created_by_user_id !== reviewer.id
    ) {
      return err(
        makeError(
          "FORBIDDEN",
          "Only the comment author or an administrator can remove this comment.",
        ),
      );
    }

    const { error: deleteError } = await admin
      .from("thesis_review_comments")
      .delete()
      .eq("id", input.commentId)
      .eq("thesis_id", input.thesisId);

    if (deleteError) {
      return err(mutationError(deleteError, "The review comment could not be removed."));
    }

    return ok({ id: input.commentId, thesisId: input.thesisId });
  } catch (error) {
    return err(
      normalizeServiceError(error, "The review comment could not be removed."),
    );
  }
}

export async function setReviewStatus(
  input: SetReviewStatusInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    await requireRole(["admin"]);

    if (!["for_review", "flagged", "accepted", "trashed"].includes(input.nextStatus)) {
      return err(makeError("VALIDATION_FAILED", "A valid next review status is required."));
    }

    if (input.nextStatus === "accepted") {
      const submission = await loadReviewSubmission(input.thesisId);
      if (!isProjectProgress(submission.projectProgress)) {
        return err(makeError("VALIDATION_FAILED", "Set a valid project progress before accepting this submission."));
      }
      const progressErrors = getProgressRequirementErrors({
        progress: submission.projectProgress,
        proposalApprovedOn: submission.proposalApprovedOn,
        publicationDate: submission.publicationDate,
        publicationLink: submission.publicationLink,
        conference: submission.conference,
        hasPrimaryPdf: Boolean(submission.primaryFile),
      });
      if (progressErrors.length > 0) {
        return err(makeError("VALIDATION_FAILED", progressErrors[0]));
      }

      if (submission.projectProgress === "in_progress") {
        const { data: media, error: mediaError } = await createAdminClient()
          .from("thesis_media")
          .select("published_storage_path")
          .eq("thesis_id", input.thesisId)
          .eq("asset_kind", "teaser_thumbnail")
          .maybeSingle();
        if (mediaError) return err(makeError("SUPABASE_ERROR", "The teaser thumbnail's privacy could not be checked."));
        if (media?.published_storage_path) {
          return err(makeError("CONFIGURATION_REQUIRED", "This WIP cover already has a public copy. Reconcile it in Storage before accepting this submission."));
        }
      }
    }

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc("set_review_status", {
      target_thesis_id: input.thesisId,
      next_status: input.nextStatus,
    });

    if (rpcError) {
      return err(mutationError(rpcError, "The review status could not be changed."));
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(
      normalizeServiceError(error, "The review status could not be changed."),
    );
  }
}

/** WIP stays staged; only completed work may publish a cover during acceptance. */
export async function finalizeReviewAcceptance(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(thesisId);
    if (validationError) return err(validationError);
    await requireRole(["admin"]);

    const submission = await loadReviewSubmission(thesisId);
    if (submission.fieldComments.some((comment) => comment.memberRevisedAt === null)) {
      return err(
        makeError(
          "VALIDATION_FAILED",
          "Resolve or remove all revision comments before approving this submission.",
        ),
      );
    }
    if (!isProjectProgress(submission.projectProgress)) {
      return err(makeError("VALIDATION_FAILED", "Set a valid project progress before accepting this submission."));
    }
    const progressErrors = getProgressRequirementErrors({
      progress: submission.projectProgress,
      proposalApprovedOn: submission.proposalApprovedOn,
      publicationDate: submission.publicationDate,
      publicationLink: submission.publicationLink,
      conference: submission.conference,
      hasPrimaryPdf: Boolean(submission.primaryFile),
    });
    if (progressErrors.length > 0) {
      return err(makeError("VALIDATION_FAILED", progressErrors[0]));
    }

    if (submission.projectProgress === "in_progress") {
      return setReviewStatus({ thesisId, nextStatus: "accepted" });
    }

    const admin = createAdminClient();
    const { data: media, error: mediaError } = await admin
      .from("thesis_media")
      .select("staging_storage_path, published_storage_path")
      .eq("thesis_id", thesisId)
      .eq("asset_kind", "teaser_thumbnail")
      .maybeSingle();
    if (mediaError) return err(makeError("SUPABASE_ERROR", "The teaser thumbnail could not be prepared for acceptance."));

    if (!media) return setReviewStatus({ thesisId, nextStatus: "accepted" });
    if (media.published_storage_path) {
      const supabase = await createClient();
      const { error } = await supabase.rpc("accept_submission_with_teaser", {
        target_thesis_id: thesisId,
        target_published_storage_path: media.published_storage_path,
      });
      if (error) return err(mutationError(error, "The submission could not be accepted."));
      return ok(await loadReviewSubmission(thesisId));
    }

    const promoted = await promoteTeaserThumbnailToPublic(thesisId, media.staging_storage_path);
    if (!promoted.publicPath) {
      return err(makeError("SUPABASE_ERROR", promoted.error ?? "The teaser thumbnail could not be promoted."));
    }

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc("accept_submission_with_teaser", {
      target_thesis_id: thesisId,
      target_published_storage_path: promoted.publicPath,
    });
    if (rpcError) {
      const cleanupError = await removePublicTeaserThumbnail(promoted.publicPath);
      return err(makeError(
        isMissingReviewRpc(rpcError, "accept_submission_with_teaser") ? "CONFIGURATION_REQUIRED" : "SUPABASE_ERROR",
        isMissingReviewRpc(rpcError, "accept_submission_with_teaser")
          ? "Teaser acceptance is not configured yet. Please ask an administrator to complete the review update."
          : "The submission could not be accepted.",
        cleanupError ? { public_storage_cleanup_error: cleanupError } : undefined,
      ));
    }

    return ok(await loadReviewSubmission(thesisId));
  } catch (error) {
    return err(normalizeServiceError(error, "The submission could not be accepted."));
  }
}

export async function adminUpdateSubmissionMetadata(
  input: AdminUpdateSubmissionMetadataInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    const payloadError = validateUpdatePayload(input.values);
    if (payloadError) {
      return err(payloadError);
    }

    const correctionReason = input.correctionReason.trim();
    if (!correctionReason) {
      return err(makeError("VALIDATION_FAILED", "A correction reason is required."));
    }

    if (correctionReason.length > 500) {
      return err(makeError("VALIDATION_FAILED", "The correction reason must be 500 characters or fewer."));
    }

    const reviewer = await requireRole(["admin"]);

    if (input.values.project_progress === "in_progress") {
      const { data: media, error: mediaError } = await createAdminClient()
        .from("thesis_media")
        .select("published_storage_path")
        .eq("thesis_id", input.thesisId)
        .eq("asset_kind", "teaser_thumbnail")
        .maybeSingle();
      if (mediaError) return err(makeError("SUPABASE_ERROR", "The teaser thumbnail's privacy could not be checked."));
      if (media?.published_storage_path) {
        return err(makeError("CONFIGURATION_REQUIRED", "Reconcile this cover's public Storage copy before changing the project to WIP."));
      }
    }

    const previousSubmission = await loadReviewSubmission(input.thesisId);
    const editedFieldKeys = getDirectlyEditedReviewFieldKeys(
      {
        title: previousSubmission.title,
        department: previousSubmission.department,
        studyType: previousSubmission.studyType,
        projectProgress: previousSubmission.projectProgress,
        proposalApprovedOn: previousSubmission.proposalApprovedOn,
        publicationDate: previousSubmission.publicationDate,
        publicationLink: previousSubmission.publicationLink,
        deploymentLink: previousSubmission.deploymentLink,
        conference: previousSubmission.conference,
        researchArea: previousSubmission.researchArea,
        abstract: previousSubmission.abstract,
        recommendations: previousSubmission.recommendations,
        lessonsLearned: previousSubmission.lessonsLearned,
        authors: previousSubmission.authors,
        advisers: previousSubmission.advisers,
        tags: previousSubmission.tags,
      },
      {
        title: input.values.title !== undefined ? input.values.title.trim() : previousSubmission.title,
        department: input.values.department !== undefined ? input.values.department : previousSubmission.department,
        studyType: input.values.study_type !== undefined ? input.values.study_type : previousSubmission.studyType,
        projectProgress: input.values.project_progress !== undefined ? input.values.project_progress : previousSubmission.projectProgress,
        proposalApprovedOn: input.values.proposal_approved_on !== undefined ? input.values.proposal_approved_on || null : previousSubmission.proposalApprovedOn,
        publicationDate: input.values.publication_date !== undefined ? input.values.publication_date || null : previousSubmission.publicationDate,
        publicationLink: input.values.publication_link !== undefined ? input.values.publication_link.trim() || null : previousSubmission.publicationLink,
        deploymentLink: input.values.deployment_link !== undefined ? input.values.deployment_link?.trim() || null : previousSubmission.deploymentLink,
        conference: input.values.conference !== undefined ? input.values.conference.trim() || null : previousSubmission.conference,
        researchArea: input.values.research_area !== undefined ? input.values.research_area || null : previousSubmission.researchArea,
        abstract: input.values.abstract !== undefined ? input.values.abstract.trim() : previousSubmission.abstract,
        recommendations: input.values.recommendations !== undefined ? input.values.recommendations.trim() || null : previousSubmission.recommendations,
        lessonsLearned: input.values.lessons_learned !== undefined ? input.values.lessons_learned.trim() || null : previousSubmission.lessonsLearned,
        authors: input.values.authors
          ?.filter((entry) => entry.contribution_role === "author")
          .map((entry) => entry.display_name.trim()),
        advisers: input.values.authors
          ?.filter((entry) => entry.contribution_role === "adviser")
          .map((entry) => entry.display_name.trim()),
        tags: input.values.tags?.map((tag) => tag.trim()).filter(Boolean),
      },
    );

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc(
      "admin_update_submission_metadata_with_deployment",
      {
        target_thesis_id: input.thesisId,
        payload: buildUpdatePayload(input.values),
        correction_reason: correctionReason,
      },
    );

    if (rpcError) {
      return err(mutationError(rpcError, "The submission metadata could not be corrected."));
    }

    if (editedFieldKeys.length > 0) {
      const admin = createAdminClient();
      const nowIso = new Date().toISOString();
      const { error: resolveError } = await admin
        .from("thesis_review_comments")
        .update({
          member_revised_at: nowIso,
          addressed_at: nowIso,
          addressed_by_user_id: reviewer.id,
        })
        .eq("thesis_id", input.thesisId)
        .in("field_key", editedFieldKeys)
        .is("member_revised_at", null);

      if (resolveError) {
        return err(mutationError(resolveError, "The edited field comments could not be updated."));
      }

      const { error: insertError } = await admin
        .from("thesis_review_comments")
        .insert(
          editedFieldKeys.map((fieldKey) => ({
            thesis_id: input.thesisId,
            field_key: fieldKey,
            comment: `Admin metadata correction: ${correctionReason}`,
            created_by_user_id: reviewer.id,
            addressed_at: nowIso,
            addressed_by_user_id: reviewer.id,
            member_revised_at: nowIso,
          })),
        );

      if (insertError) {
        return err(mutationError(insertError, "The direct edit reason could not be recorded on the edited fields."));
      }
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(
      normalizeServiceError(error, "The submission metadata could not be corrected."),
    );
  }
}

export async function adminReplaceSubmissionPdf(
  input: AdminReplaceSubmissionPdfInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    const correctionReason = input.correctionReason?.trim() ?? "";
    if (correctionReason.length > 500) {
      return err(makeError("VALIDATION_FAILED", "The correction reason must be 500 characters or fewer."));
    }

    const reviewer = await requireRole(["admin"]);

    if (!(input.file instanceof File)) {
      return err(makeError("VALIDATION_FAILED", "A PDF file is required."));
    }
    const fileValidationError = await validateThesisPdf(input.file);
    if (fileValidationError) {
      return err(makeError("VALIDATION_FAILED", fileValidationError));
    }

    const admin = createAdminClient();
    const [thesisResult, existingFileResult] = await Promise.all([
      admin
        .from("theses")
        .select("id, review_status")
        .eq("id", input.thesisId)
        .maybeSingle(),
      admin
        .from("thesis_files")
        .select("id, storage_path")
        .eq("thesis_id", input.thesisId)
        .eq("is_primary", true)
        .eq("file_type", THESIS_PDF_MIME_TYPE)
        .maybeSingle(),
    ]);

    if (thesisResult.error) {
      return err(mutationError(thesisResult.error, "The thesis could not be loaded."));
    }
    if (!thesisResult.data) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }
    if (thesisResult.data.review_status === "trashed") {
      return err(makeError("FORBIDDEN", "Restore a trashed submission before replacing its PDF."));
    }
    if (existingFileResult.error) {
      return err(mutationError(existingFileResult.error, "The current PDF metadata could not be loaded."));
    }

    const existingPrimary = existingFileResult.data;
    let storedFile: { filePath: string };
    try {
      storedFile = await uploadAdminThesisPdfToStorage(input.file, reviewer.id);
    } catch (uploadError) {
      return err(
        makeError(
          "SUPABASE_ERROR",
          uploadError instanceof Error
            ? uploadError.message
            : "The replacement PDF could not be uploaded.",
        ),
      );
    }

    if (existingPrimary) {
      const { error: demoteError } = await admin
        .from("thesis_files")
        .update({ is_primary: false })
        .eq("id", existingPrimary.id);

      if (demoteError) {
        await removeThesisFileFromStorage(storedFile.filePath);
        return err(mutationError(demoteError, "The previous PDF could not be updated."));
      }
    }

    const { error: insertFileError } = await admin
      .from("thesis_files")
      .insert({
        thesis_id: input.thesisId,
        storage_path: storedFile.filePath,
        file_type: THESIS_PDF_MIME_TYPE,
        is_primary: true,
      });

    if (insertFileError) {
      if (existingPrimary) {
        await admin
          .from("thesis_files")
          .update({ is_primary: true })
          .eq("id", existingPrimary.id);
      }
      await removeThesisFileFromStorage(storedFile.filePath);
      return err(mutationError(insertFileError, "The replacement PDF could not be linked to this submission."));
    }

    const nowIso = new Date().toISOString();
    await admin
      .from("theses")
      .update({ updated_at: nowIso })
      .eq("id", input.thesisId);

    const { error: resolveError } = await admin
      .from("thesis_review_comments")
      .update({
        member_revised_at: nowIso,
        addressed_at: nowIso,
        addressed_by_user_id: reviewer.id,
      })
      .eq("thesis_id", input.thesisId)
      .eq("field_key", "pdf_general")
      .is("member_revised_at", null);

    if (resolveError) {
      return err(mutationError(resolveError, "The PDF review comments could not be updated."));
    }

    const adminPdfComment = correctionReason
      ? `Admin PDF replacement: ${correctionReason}`
      : existingPrimary
        ? "Admin PDF replacement: Replaced primary PDF."
        : "Admin PDF replacement: Attached primary PDF.";

    const { error: insertCommentError } = await admin
      .from("thesis_review_comments")
      .insert({
        thesis_id: input.thesisId,
        field_key: "pdf_general",
        comment: adminPdfComment,
        created_by_user_id: reviewer.id,
        addressed_at: nowIso,
        addressed_by_user_id: reviewer.id,
        member_revised_at: nowIso,
      });

    if (insertCommentError) {
      return err(mutationError(insertCommentError, "The PDF replacement note could not be recorded."));
    }

    await admin.from("thesis_audits").insert({
      thesis_id: input.thesisId,
      changed_by_user_id: reviewer.id,
      event: "pdf_replaced",
      change_description: correctionReason
        ? `Administrator replaced the primary PDF: ${correctionReason}`
        : existingPrimary
          ? "Administrator replaced the primary PDF."
          : "Administrator attached a primary PDF.",
      change_details: {
        had_previous_pdf: Boolean(existingPrimary),
        correction_reason: correctionReason || null,
      },
    });

    if (existingPrimary?.storage_path) {
      await removeThesisFileFromStorage(existingPrimary.storage_path);
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(
      normalizeServiceError(error, "The replacement PDF could not be saved."),
    );
  }
}

export async function listOwnSubmissions(
  params: OwnSubmissionListParams = {},
): Promise<ServiceResult<MySubmissionListItem[]>> {
  try {
    const user = await requireSession();

    if (params.status && params.status !== "all" && !isReviewStatus(params.status)) {
      return err(makeError("VALIDATION_FAILED", "A valid review status is required."));
    }

    const supabase = await createClient();
    let query = supabase
      .from("theses")
      .select(`
        id,
        title,
        abstract,
        year,
        department,
        research_area,
        review_status,
        publication_date,
        publication_link,
        conference,
        recommendations,
        lessons_learned,
        submitted_by_user_id,
        created_at,
        updated_at,
        study_type
      `)
      .eq("submitted_by_user_id", user.id)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false });

    if (params.status && params.status !== "all") {
      query = query.eq("review_status", params.status);
    } else {
      query = query.neq("review_status", "trashed");
    }

    if (params.q?.trim()) {
      query = query.ilike("title", `%${params.q.trim()}%`);
    }

    const { data, error } = await query;
    if (error) {
      return err(makeError("SUPABASE_ERROR", "Your submissions could not be loaded."));
    }

    const theses = (data ?? []) as ThesisRow[];
    const ids = theses.map((thesis) => thesis.id);
    const {
      authors,
      totalCommentCounts,
      pendingRevisionCommentCounts,
    } = await loadListAuthorsAndCommentCounts(ids);

    return ok(
      theses.map((thesis) => ({
        ...mapListItem(thesis, authors, totalCommentCounts.get(thesis.id) ?? 0),
        flaggedCommentCount:
          thesis.review_status === "flagged"
            ? pendingRevisionCommentCounts.get(thesis.id) ?? 0
            : 0,
      })),
    );
  } catch (error) {
    return err(
      normalizeServiceError(error, "Your submissions could not be loaded."),
    );
  }
}

export async function getOwnSubmissionForCorrection(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(thesisId);
    if (validationError) {
      return err(validationError);
    }

    const user = await requireSession();
    if (user.role !== "member") {
      return err(makeError("FORBIDDEN", "An active member account is required."));
    }
    return ok(await loadReviewSubmission(thesisId, user.id));
  } catch (error) {
    return err(
      normalizeServiceError(error, "Your submission could not be loaded."),
    );
  }
}

export async function updateFlaggedSubmission(
  input: UpdateFlaggedSubmissionInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    const payloadError = validateUpdatePayload(input.values);
    if (payloadError) {
      return err(payloadError);
    }

    const user = await requireSession();
    if (user.role !== "member") {
      return err(makeError("FORBIDDEN", "An active member account is required."));
    }
    await requireOwnership(input.thesisId, user.id);

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc("update_flagged_submission_with_deployment", {
      target_thesis_id: input.thesisId,
      payload: buildUpdatePayload(input.values),
    });

    if (rpcError) {
      return err(mutationError(rpcError, "Your submission changes could not be saved."));
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(
      normalizeServiceError(error, "Your submission changes could not be saved."),
    );
  }
}

/**
 * Members may replace or remove their own thumbnail only while flagged. Admins
 * may correct it directly. Moderators are deliberately excluded: their role is
 * limited to review comments and status decisions, never asset replacement.
 */
export async function replaceTeaserThumbnail(
  input: ReplaceTeaserThumbnailInput,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) return err(validationError);
    if (input.file) {
      const fileValidationError = await validateTeaserThumbnail(input.file);
      if (fileValidationError) return err(makeError("VALIDATION_FAILED", fileValidationError));
    }

    const user = await requireSession();
    if (user.role === "moderator") {
      return err(makeError("FORBIDDEN", "Moderators can comment on teaser thumbnails but cannot replace them."));
    }
    if (user.role === "member") await requireOwnership(input.thesisId, user.id);

    const admin = user.role === "admin" ? createAdminClient() : null;
    let existingPublicPath: string | null = null;
    let shouldPublishReplacement = false;
    if (admin) {
      const [thesisResult, mediaResult] = await Promise.all([
        admin.from("theses")
          .select("review_status, project_progress")
          .eq("id", input.thesisId)
          .maybeSingle(),
        admin.from("thesis_media")
          .select("published_storage_path")
          .eq("thesis_id", input.thesisId)
          .eq("asset_kind", "teaser_thumbnail")
          .maybeSingle(),
      ]);
      if (thesisResult.error || mediaResult.error) {
        return err(makeError("SUPABASE_ERROR", "The teaser thumbnail's publication state could not be checked."));
      }
      if (!thesisResult.data) return err(makeError("NOT_FOUND", "Thesis not found."));
      existingPublicPath = mediaResult.data?.published_storage_path ?? null;
      if (existingPublicPath && thesisResult.data.project_progress !== "completed") {
        return err(makeError("CONFIGURATION_REQUIRED", "This protected cover already has a public copy. Reconcile it in Storage before replacing the cover."));
      }
      shouldPublishReplacement = thesisResult.data.review_status === "accepted"
        && thesisResult.data.project_progress === "completed";
    }

    let storedTeaser: Awaited<ReturnType<typeof uploadTeaserThumbnailToStaging>> | null = null;
    let promotedPath: string | null = null;
    if (input.file) {
      try {
        storedTeaser = user.role === "admin"
          ? await uploadAdminTeaserThumbnailToStaging(input.file, user.id)
          : await uploadTeaserThumbnailToStaging(input.file, user.id);
        if (shouldPublishReplacement) {
          const promoted = await promoteTeaserThumbnailToPublic(input.thesisId, storedTeaser.filePath);
          if (!promoted.publicPath) {
            await removeTeaserThumbnailFromStaging(storedTeaser.filePath);
            return err(makeError("SUPABASE_ERROR", promoted.error ?? "The teaser thumbnail could not be promoted."));
          }
          promotedPath = promoted.publicPath;
        }
      } catch (uploadError) {
        return err(makeError(
          "SUPABASE_ERROR",
          uploadError instanceof Error ? uploadError.message : "The teaser thumbnail could not be uploaded.",
        ));
      }
    }

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc("replace_teaser_thumbnail", {
      target_thesis_id: input.thesisId,
      target_storage_path: storedTeaser?.filePath ?? null,
      target_mime_type: storedTeaser?.mimeType ?? null,
      target_byte_size: storedTeaser?.byteSize ?? null,
      target_published_storage_path: promotedPath,
    });
    if (rpcError) {
      const cleanupError = storedTeaser
        ? await removeTeaserThumbnailFromStaging(storedTeaser.filePath)
        : null;
      if (promotedPath) await removePublicTeaserThumbnail(promotedPath);
      return err(makeError(
        isMissingReviewRpc(rpcError, "replace_teaser_thumbnail")
          ? "CONFIGURATION_REQUIRED"
          : "SUPABASE_ERROR",
        isMissingReviewRpc(rpcError, "replace_teaser_thumbnail")
          ? "Thumbnail replacement is not configured yet. Please ask an administrator to complete the review update."
          : "The teaser thumbnail could not be linked to this submission.",
        cleanupError ? { storage_cleanup_error: cleanupError } : undefined,
      ));
    }

    if (user.role === "admin" && existingPublicPath) {
      await removePublicTeaserThumbnail(existingPublicPath);
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(normalizeServiceError(error, "The teaser thumbnail could not be updated."));
  }
}

export async function saveFlaggedSubmissionCorrection(input: {
  thesisId: number;
  values: Partial<SubmitThesisInput>;
  file?: File | null;
}): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    const payloadError = validateUpdatePayload(input.values);
    if (payloadError) {
      return err(payloadError);
    }

    if (input.file) {
      const fileValidationError = await validateThesisPdf(input.file);
      if (fileValidationError) {
        return err(makeError("VALIDATION_FAILED", fileValidationError));
      }
    }

    const user = await requireSession();
    if (user.role !== "member") {
      return err(makeError("FORBIDDEN", "An active member account is required."));
    }
    await requireOwnership(input.thesisId, user.id);

    let storedFile: { filePath: string } | null = null;
    if (input.file) {
      try {
        storedFile = await uploadThesisFileToStorage(input.file, user.id);
      } catch (uploadError) {
        return err(
          makeError(
            "SUPABASE_ERROR",
            uploadError instanceof Error
              ? uploadError.message
              : "The corrected PDF could not be uploaded.",
          ),
        );
      }
    }

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc(
      "save_flagged_submission_correction",
      {
        target_thesis_id: input.thesisId,
        payload: buildUpdatePayload(input.values),
        target_storage_path: storedFile?.filePath ?? null,
        target_file_type: storedFile ? THESIS_PDF_MIME_TYPE : null,
      },
    );

    if (rpcError) {
      const cleanupError = storedFile
        ? await removeThesisFileFromStorage(storedFile.filePath)
        : null;
      const operationError = isMissingReviewRpc(
        rpcError,
        "save_flagged_submission_correction",
      )
        ? makeError(
            "CONFIGURATION_REQUIRED",
            "Your correction could not be saved because the review system update is incomplete. Please ask an administrator to complete the update.",
          )
        : mutationError(rpcError, "Your correction could not be saved.");
      return err({
        ...operationError,
        ...(cleanupError
          ? {
              details: {
                ...(operationError.details ?? {}),
                storage_cleanup_error: cleanupError,
              },
            }
          : {}),
      });
    }

    if (input.values.study_type !== undefined || input.values.deployment_link !== undefined) {
      const { error: deploymentError } = await supabase.rpc(
        "update_flagged_submission_with_deployment",
        {
          target_thesis_id: input.thesisId,
          payload: buildUpdatePayload({
            study_type: input.values.study_type,
            deployment_link: input.values.deployment_link,
          }),
        },
      );
      if (deploymentError) {
        return err(mutationError(deploymentError, "The deployment link could not be saved."));
      }
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(
      normalizeServiceError(error, "Your correction could not be saved."),
    );
  }
}

export async function replaceFlaggedSubmissionPdf(input: {
  thesisId: number;
  file: File;
}): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(input.thesisId);
    if (validationError) {
      return err(validationError);
    }

    const fileValidationError = await validateThesisPdf(input.file);
    if (fileValidationError) {
      return err(makeError("VALIDATION_FAILED", fileValidationError));
    }

    const user = await requireSession();
    if (user.role !== "member") {
      return err(makeError("FORBIDDEN", "An active member account is required."));
    }
    await requireOwnership(input.thesisId, user.id);

    let storedFile: { filePath: string };
    try {
      storedFile = await uploadThesisFileToStorage(input.file, user.id);
    } catch (uploadError) {
      return err(
        makeError(
          "SUPABASE_ERROR",
          uploadError instanceof Error
            ? uploadError.message
            : "The corrected PDF could not be uploaded.",
        ),
      );
    }

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc(
      "replace_flagged_submission_file",
      {
        target_thesis_id: input.thesisId,
        target_storage_path: storedFile.filePath,
        target_file_type: THESIS_PDF_MIME_TYPE,
      },
    );

    if (rpcError) {
      const cleanupError = await removeThesisFileFromStorage(storedFile.filePath);
      const operationError = isMissingReviewRpc(
        rpcError,
        "replace_flagged_submission_file",
      )
        ? makeError(
            "CONFIGURATION_REQUIRED",
            "The corrected PDF could not be linked to your submission because the review system update is incomplete. Please ask an administrator to complete the update.",
          )
        : mutationError(rpcError, "The corrected PDF could not be attached.");
      return err({
        ...operationError,
        ...(cleanupError
          ? {
              details: {
                ...(operationError.details ?? {}),
                storage_cleanup_error: cleanupError,
              },
            }
          : {}),
      });
    }

    return ok(await loadReviewSubmission(input.thesisId));
  } catch (error) {
    return err(
      normalizeServiceError(error, "The corrected PDF could not be attached."),
    );
  }
}

export async function resubmitFlaggedSubmission(
  thesisId: number,
): Promise<ServiceResult<ReviewSubmission>> {
  try {
    const validationError = validateThesisId(thesisId);
    if (validationError) {
      return err(validationError);
    }

    const user = await requireSession();
    if (user.role !== "member") {
      return err(makeError("FORBIDDEN", "An active member account is required."));
    }
    await requireOwnership(thesisId, user.id);

    const supabase = await createClient();
    const { error: rpcError } = await supabase.rpc("resubmit_flagged_submission", {
      target_thesis_id: thesisId,
    });

    if (rpcError) {
      return err(mutationError(rpcError, "Your submission could not be resubmitted."));
    }

    const submission = await loadReviewSubmission(thesisId);
    if (submission.reviewStatus !== "for_review") {
      return err(
        makeError(
          "SUPABASE_ERROR",
          "Your submission was not returned to the review queue. Please try again.",
        ),
      );
    }

    return ok(submission);
  } catch (error) {
    return err(
      normalizeServiceError(error, "Your submission could not be resubmitted."),
    );
  }
}
