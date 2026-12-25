import { createAdminClient } from "../supabase/admin";
import "server-only";
import { DEPARTMENTS } from "../domain/departments";
import { isResearchAreaId, RESEARCH_AREA_IDS } from "../domain/research-areas";
import type { ProjectProgress } from "../domain/progress-policy";
import { getThesisAccess } from "../auth/thesis-access";
import { err, makeError, ok } from "./result";
import { truncateAbstractPreview } from "./abstract-preview";
import { getCurrentUser } from "./auth-service";
import { isSchoolThesisBrowseEnabled, querySchoolTheses, querySchoolBrowseYears, type SchoolBrowseVisibilityScope } from "./school-thesis-browse";
import { isSchoolPublicReleaseEnabled } from "./school-postgres-config";
import type {
  FilterOptions,
  ServiceResult,
  ThesisAuthor,
  ThesisCard,
  ThesisDetail,
  ThesisListParams,
  ThesisBrowseFilters,
  ThesisCardQueryRow,
  CurrentUser,
} from "./types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function mapAuthor(a: {
  id: number;
  user_id: string | null;
  display_name: string;
  contribution_role: string;
  sort_order: number | null;
}): ThesisAuthor {
  return {
    id: a.id,
    user_id: a.user_id,
    display_name: a.display_name,
    contribution_role: a.contribution_role as ThesisAuthor["contribution_role"],
    sort_order: a.sort_order,
  };
}

function compareAuthors(a: ThesisAuthor, b: ThesisAuthor): number {
  const roleRank = (role: ThesisAuthor["contribution_role"]) => (role === "author" ? 0 : 1);
  const roleDiff = roleRank(a.contribution_role) - roleRank(b.contribution_role);
  if (roleDiff !== 0) return roleDiff;
  const sortA = a.sort_order ?? Number.POSITIVE_INFINITY;
  const sortB = b.sort_order ?? Number.POSITIVE_INFINITY;
  if (sortA !== sortB) return sortA - sortB;
  return a.id - b.id;
}

function mapAndSortAuthors(
  authors: {
    id: number;
    user_id: string | null;
    display_name: string;
    contribution_role: string;
    sort_order: number | null;
  }[] | null | undefined,
): ThesisAuthor[] {
  return (authors ?? []).map(mapAuthor).sort(compareAuthors);
}

const THESIS_CARD_SELECT = `
  id, title, year, abstract, department, research_area, study_type,
  review_status, project_progress,
  thesis_authors (id, user_id, display_name, contribution_role, sort_order),
  thesis_tags (tag)
`;

function getBrowseProgress(viewer: CurrentUser | null): ProjectProgress[] {
  return (["completed", "in_progress"] as const).filter((project_progress) =>
    getThesisAccess({ review_status: "accepted", project_progress }, viewer).canBrowse,
  );
}

function getBrowseScope(viewer: CurrentUser | null): SchoolBrowseVisibilityScope {
  return viewer?.id && ["member", "moderator", "admin"].includes(viewer.role)
    ? "university"
    : "public_only";
}

function escapeSearchPattern(value: string) {
  // Literal substring search: user punctuation must not become a regex operator.
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createBrowseQuery(
  supabase: ReturnType<typeof createAdminClient>,
  progress: ProjectProgress[],
  filters: ThesisBrowseFilters,
) {
  const { searchPattern, researchAreaPattern, tags } = filters;
  const searchEmbeds = searchPattern ? ", search_authors:thesis_authors(), search_tags:thesis_tags()" : "";
  // Separate aliases filter the parent without trimming the card's full tag list.
  const requiredTags = tags.map((_, index) => `, required_tag_${index}:thesis_tags!inner()`).join("");
  let query = supabase.from("theses")
    .select(`${THESIS_CARD_SELECT}${searchEmbeds}${requiredTags}`, { count: "exact" })
    .eq("review_status", "accepted")
    .in("project_progress", progress);

  if (searchPattern) {
    // Quote values in raw PostgREST logic; URL encoding is handled by the SDK.
    const quotedPattern = JSON.stringify(searchPattern);
    query = query
      .filter("search_authors.display_name", "imatch", searchPattern)
      .filter("search_tags.tag", "imatch", searchPattern)
      .or(`title.imatch.${quotedPattern},abstract.imatch.${quotedPattern},search_authors.not.is.null,search_tags.not.is.null`);
  }
  if (filters.department?.length) query = query.in("department", filters.department);
  if (filters.study_type?.length) query = query.in("study_type", filters.study_type);
  if (filters.year_from !== undefined) query = query.gte("year", filters.year_from);
  if (filters.year_to !== undefined) query = query.lte("year", filters.year_to);
  if (researchAreaPattern) query = query.filter("research_area", "match", researchAreaPattern);
  tags.forEach((tag, index) => {
    query = query.eq(`required_tag_${index}.tag`, tag);
  });
  return query.order("year", { ascending: false }).order("id", { ascending: false });
}

function mapToThesisCard(row: ThesisCardQueryRow, publicReleaseEnabled = false): ThesisCard {
  return {
    id: row.id,
    title: row.title,
    year: row.year,
    abstract_preview: truncateAbstractPreview(row.abstract),
    research_area: row.research_area ?? null,
    department: row.department,
    study_type: row.study_type,
    project_progress: row.project_progress,
    ...(publicReleaseEnabled ? { publicReleased: getThesisAccess(row, null, true).isPublicRecord } : {}),
    authors: mapAndSortAuthors(row.thesis_authors),
    tags: (row.thesis_tags ?? []).map((t: { tag: string }) => t.tag),
  };
}

// ─── Visibility-scoped Browsing & Search ───────────────────────────────────────

/**
 * Future HTTP equivalent: GET /api/theses
 * Resolves the active reader and applies visibility before filters/count/paging.
 * Guests see accepted completed work; active members also see accepted WIP.
 * Default sort: year DESC, id DESC.
 * Used by: Browse/Search page.
 */
export async function getTheses(
  params?: ThesisListParams,
): Promise<ServiceResult<ThesisCard[]>> {
  try {
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 20;
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100
      || !Number.isSafeInteger(page * limit)) {
      return err(makeError("VALIDATION_FAILED", "Use a valid page and a page size from 1 to 100."));
    }
    if (params?.research_area?.some((area) => !isResearchAreaId(area))) {
      return err(makeError("VALIDATION_FAILED", "Choose a valid research area."));
    }
    if ((params?.tag?.length ?? 0) > 20) {
      return err(makeError("VALIDATION_FAILED", "Choose at most 20 tags."));
    }

    const viewerResult = await getCurrentUser();
    const viewer = viewerResult.error ? null : viewerResult.data;
    const progress = getBrowseProgress(viewer);
    const offset = (page - 1) * limit;
    const search = params?.q?.trim();
    const areas = [...new Set(params?.research_area)];
    const filters: ThesisBrowseFilters = {
      department: params?.department,
      study_type: params?.study_type,
      year_from: params?.year_from,
      year_to: params?.year_to,
      searchPattern: search ? escapeSearchPattern(search) : null,
      // Canonical IDs are validated above. Match whole CSV tokens.
      researchAreaPattern: areas.length
        ? `(^|,)[[:space:]]*(${areas.join("|")})[[:space:]]*(,|$)`
        : null,
      tags: [...new Set(params?.tag?.map((tag) => tag.trim()).filter(Boolean))],
    };

    let rows: ThesisCardQueryRow[];
    let count: number;
    let publicReleaseEnabled = false;
    if (await isSchoolThesisBrowseEnabled()) {
      publicReleaseEnabled = isSchoolPublicReleaseEnabled();
      try {
        ({ rows, count } = await querySchoolTheses(filters, progress, offset, limit, getBrowseScope(viewer)));
      } catch (error) {
        const code = error instanceof Error && "code" in error && typeof error.code === "string"
          && /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : undefined;
        console.error("[school-thesis-browse] DCISM Postgres query failed", { code });
        return err(makeError("DATABASE_ERROR", "Research results could not be loaded."));
      }
    } else {
      const supabase = createAdminClient();
      const query = createBrowseQuery(supabase, progress, filters);
      let result = await query.range(offset, offset + limit - 1);

      // An out-of-range page still needs a trustworthy scoped total for navigation.
      if (result.error?.code === "PGRST103") {
        result = await createBrowseQuery(supabase, progress, filters).range(0, 0);
        if (!result.error && result.count !== null) {
          return ok([], { total_count: result.count, page, limit });
        }
      }
      if (result.error || result.count === null) {
        return err(makeError("SUPABASE_ERROR", "Research results could not be loaded."));
      }
      rows = (result.data ?? []) as unknown as ThesisCardQueryRow[];
      count = result.count;
    }
    if (rows.some((row) => !getThesisAccess(row, viewer, publicReleaseEnabled).canBrowse)) {
      // Never silently remove rows and return a count from a different dataset.
      return err(makeError("CONFIGURATION_REQUIRED", "Research visibility could not be confirmed."));
    }
    return ok(rows.map((row) => mapToThesisCard(row, publicReleaseEnabled)), { total_count: count, page, limit });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to load theses.";
    return err(makeError("SUPABASE_ERROR", message));
  }
}

async function getRelatedTheses(
  supabase: ReturnType<typeof createAdminClient>,
  viewer: CurrentUser | null,
  thesisId: number,
  tags: string[],
): Promise<ThesisCard[]> {
  if (tags.length === 0) return [];
  const progress = getBrowseProgress(viewer);
  const overlap = new Map<number, Set<string>>();
  let offset = 0;

  // Scope the joined thesis before collecting/ranking matches. Paging avoids
  // letting the API row cap or hidden records decide the five visible results.
  while (true) {
    const { data, error, count } = await supabase.from("thesis_tags")
      .select("thesis_id, tag, visible_thesis:theses!inner()", { count: "exact" })
      .in("tag", tags)
      .neq("thesis_id", thesisId)
      .eq("visible_thesis.review_status", "accepted")
      .in("visible_thesis.project_progress", progress)
      .order("thesis_id", { ascending: false })
      .order("tag", { ascending: true })
      .range(offset, offset + 499);
    if (error || count === null || (!data?.length && offset < count)) return [];
    const rows = (data ?? []) as unknown as { thesis_id: number; tag: string }[];
    for (const row of rows) {
      const matches = overlap.get(row.thesis_id) ?? new Set<string>();
      matches.add(row.tag);
      overlap.set(row.thesis_id, matches);
    }
    offset += rows.length;
    if (offset >= count) break;
  }

  const ids = [...overlap.entries()]
    .sort(([idA, tagsA], [idB, tagsB]) => tagsB.size - tagsA.size || idB - idA)
    .slice(0, 5)
    .map(([id]) => id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("theses")
    .select(THESIS_CARD_SELECT)
    .eq("review_status", "accepted")
    .in("project_progress", progress)
    .in("id", ids);
  if (error) return [];
  const cards = new Map(((data ?? []) as ThesisCardQueryRow[])
    .filter((row) => getThesisAccess(row, viewer).canBrowse)
    .map((row) => [row.id, mapToThesisCard(row)]));
  return ids.flatMap((id) => {
    const card = cards.get(id);
    return card ? [card] : [];
  });
}

/**
 * Future HTTP equivalent: GET /api/theses/:id
 * Resolves the active reader on the server and returns only permitted details.
 * Owner/staff read exceptions do not imply PDF download or mutation permissions.
 * Includes authors, tags, file_access, and related_theses.
 * Used by: Thesis Detail page.
 */
export async function getThesisById(
  id: number,
): Promise<ServiceResult<ThesisDetail>> {
  try {
    const viewerResult = await getCurrentUser();
    const viewer = viewerResult.error ? null : viewerResult.data;
    const supabase = createAdminClient();

    const { data, error } = await supabase
      .from("theses")
      .select(
        `
        id,
        title,
        review_status,
        project_progress,
        proposal_approved_on,
        submitted_by_user_id,
        year,
        abstract,
        department,
        research_area,
        publication_date,
        publication_link,
        deployment_link,
        conference,
        recommendations,
        lessons_learned,
        study_type,
        thesis_authors (
          id,
          user_id,
          display_name,
          contribution_role,
          sort_order
        ),
        thesis_tags (
          tag
        ),
        thesis_files (
          id,
          is_primary,
          file_type
        ),
        thesis_media (
          staging_storage_path,
          published_storage_path,
          asset_kind
        )
      `,
      )
      .eq("id", id)
      .single();

    if (error) {
      console.error("[thesis-detail] query failed", {
        thesisId: id,
        code: error.code,
        message: error.message,
        details: error.details,
      });
      if (error.code === "PGRST116") {
        return err(makeError("NOT_FOUND", "Thesis not found."));
      }
      return err(makeError("SUPABASE_ERROR", error.message));
    }

    if (!data) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }

    const access = getThesisAccess(data, viewer);
    if (!access.canReadDetail) {
      return err(makeError("NOT_FOUND", "Thesis not found."));
    }

    const tags: string[] = (data.thesis_tags ?? []).map(
      (t: { tag: string }) => t.tag,
    );
    const hasPrimaryFile = (data.thesis_files ?? []).some(
      (f: { is_primary: boolean; file_type: string }) => f.is_primary && f.file_type === "application/pdf",
    );
    const teaser = (data.thesis_media ?? []).find(
      (media: { asset_kind: string }) => media.asset_kind === "teaser_thumbnail",
    ) as { staging_storage_path: string | null; published_storage_path: string | null } | undefined;
    const hasAccessibleTeaser = access.canPreviewCover && Boolean(
      teaser?.staging_storage_path || (access.isPublicRecord && teaser?.published_storage_path),
    );

    const relatedTheses = await getRelatedTheses(supabase, viewer, id, tags);

    const detail: ThesisDetail = {
      id: data.id,
      title: data.title,
      year: data.year,
      abstract: data.abstract ?? "",
      abstract_preview: truncateAbstractPreview(data.abstract),
      department: data.department,
      study_type: data.study_type,
      project_progress: data.project_progress as ProjectProgress,
      proposal_approved_on: data.proposal_approved_on ?? null,
      research_area: data.research_area ?? null,
      publication_date: data.publication_date ?? null,
      publication_link: data.publication_link ?? null,
      deployment_link: data.deployment_link ?? null,
      conference: data.conference ?? null,
      recommendations: data.recommendations ?? null,
      lessons_learned: data.lessons_learned ?? null,
      reviewStatus: data.review_status as ThesisDetail["reviewStatus"],
      submittedByUserId: data.submitted_by_user_id,
      authors: mapAndSortAuthors(data.thesis_authors),
      tags,
      file_access: {
        has_primary_file: hasPrimaryFile,
        preview_path: hasPrimaryFile && access.canPreviewPdf ? `/api/theses/${id}/file` : null,
        download_path: hasPrimaryFile && access.canDownloadPdf ? `/api/theses/${id}/file?download=1` : null,
        download_requires_auth: !access.isPublicRecord,
      },
      related_theses: relatedTheses,
      teaser_thumbnail: hasAccessibleTeaser
        ? { preview_path: `/api/theses/${id}/teaser`, alt: `Teaser thumbnail for ${data.title}` }
        : null,
    };

    return ok(detail);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to load thesis detail.";
    return err(makeError("SUPABASE_ERROR", message));
  }
}

/**
 * Future HTTP equivalent: GET /api/filters
 * Returns controlled taxonomy and distinct years from the viewer's browse scope.
 * Used by: Browse page filter dropdowns.
 */
export async function getFilterOptions(): Promise<ServiceResult<FilterOptions>> {
  try {
    const viewerResult = await getCurrentUser();
    const viewer = viewerResult.error ? null : viewerResult.data;
    if (await isSchoolThesisBrowseEnabled()) {
      try {
        const years = await querySchoolBrowseYears(getBrowseProgress(viewer), getBrowseScope(viewer));
        return ok({ research_areas: [...RESEARCH_AREA_IDS], departments: [...DEPARTMENTS], years });
      } catch {
        return err(makeError("DATABASE_ERROR", "Filter options could not be loaded."));
      }
    }
    const supabase = createAdminClient();
    const years = new Set<number>();
    let offset = 0;
    while (true) {
      const { data, error, count } = await supabase.from("theses")
        .select("year", { count: "exact" })
        .eq("review_status", "accepted")
        .in("project_progress", getBrowseProgress(viewer))
        .order("year", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + 499);
      if (error || count === null || (!data?.length && offset < count)) {
        return err(makeError("SUPABASE_ERROR", "Filter options could not be loaded."));
      }
      for (const row of data ?? []) years.add(row.year as number);
      offset += data?.length ?? 0;
      if (offset >= count) break;
    }
    return ok({
      research_areas: [...RESEARCH_AREA_IDS],
      departments: [...DEPARTMENTS],
      years: [...years].sort((a, b) => b - a),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to load filter options.";
    return err(makeError("SUPABASE_ERROR", message));
  }
}
