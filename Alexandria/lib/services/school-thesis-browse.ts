import "server-only";

import { headers } from "next/headers";
import postgres from "postgres";
import { cache } from "react";
import type { ProjectProgress } from "../domain/progress-policy";
import {
  formatResolvedBackendLog,
  getSchoolPostgresAllowedHosts,
  getSchoolPostgresApplicationName,
  getSchoolPostgresTarget,
  getSchoolTableIdentifier,
  isSchoolPublicReleaseEnabled,
} from "./school-postgres-config";
import type { ThesisBrowseFilters, ThesisCardQueryRow } from "./types";

export { getSchoolPostgresTarget };

const LOCALHOST_DEV_HOST_PATTERN = /^((localhost|127\.0\.0\.1|\[::1\])(:\d+)?)$/;
const loggedBackendModes = new Set<string>();

function logResolvedBackendModeOnce(enabled: boolean, requestHost: string | null) {
  if (process.env.VITEST === "true") {
    return;
  }

  const message = formatResolvedBackendLog({ enabled, requestHost });
  if (!loggedBackendModes.has(message)) {
    loggedBackendModes.add(message);
    console.info(message);
  }
}

export const isSchoolThesisBrowseEnabled = cache(async () => {
  if (process.env.DCISM_POSTGRES_BROWSE_ENABLED !== "true") {
    logResolvedBackendModeOnce(false, null);
    return false;
  }

  const allowedHosts = getSchoolPostgresAllowedHosts();

  const host = (await headers()).get("host")?.toLowerCase() ?? null;
  if (!host) {
    logResolvedBackendModeOnce(false, null);
    return false;
  }
  if (allowedHosts.some((allowed) => host === allowed || host === `${allowed}:443`)) {
    logResolvedBackendModeOnce(true, host);
    return true;
  }

  if (
    process.env.NODE_ENV !== "production" &&
    process.env.DCISM_POSTGRES_ALLOW_LOCALHOST === "true" &&
    LOCALHOST_DEV_HOST_PATTERN.test(host)
  ) {
    logResolvedBackendModeOnce(true, host);
    return true;
  }

  logResolvedBackendModeOnce(false, host);
  return false;
});

let pool: ReturnType<typeof postgres> | undefined;

export function getSchoolPool() {
  if (pool) return pool;

  const database = process.env.DCISM_POSTGRES_BROWSE_DATABASE;
  const user = process.env.DCISM_POSTGRES_BROWSE_USER;
  const password = process.env.DCISM_POSTGRES_BROWSE_PASSWORD;
  if (!database || !user || !password) {
    throw new Error("The DCISM read-only browse login is not configured.");
  }

  const { host, port } = getSchoolPostgresTarget();
  const applicationName = getSchoolPostgresApplicationName("browse");
  pool = postgres({
    host,
    port,
    database,
    user,
    password,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 5,
    fetch_types: false,
    connection: {
      application_name: applicationName,
      options: "-c default_transaction_read_only=on -c statement_timeout=5000",
    },
  });
  return pool;
}

export type SchoolBrowseVisibilityScope = "public_only" | "university";

export async function querySchoolTheses(
  filters: ThesisBrowseFilters,
  progress: ProjectProgress[],
  offset: number,
  limit: number,
  visibilityScope: SchoolBrowseVisibilityScope = "public_only",
): Promise<{ rows: ThesisCardQueryRow[]; count: number }> {
  if (progress.length === 0) return { rows: [], count: 0 };
  const sql = getSchoolPool();
  const publicReleaseEnabled = isSchoolPublicReleaseEnabled();
  const requireRelease = publicReleaseEnabled && visibilityScope === "public_only";
  const { searchPattern, researchAreaPattern, tags } = filters;

  // The page and its exact count share one visibility scope and one SQL snapshot.
  // Load complete author and tag lists only for the cards on the requested page.
  const [result] = await sql<{ total_count: string; items: ThesisCardQueryRow[] }[]>`
    WITH matching AS (
      SELECT t.id, t.year
      FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
      WHERE t.review_status = 'accepted'
        AND t.project_progress IN ${sql(progress)}
        ${requireRelease
          ? sql`AND t.public_released_at IS NOT NULL AND t.public_released_by IS NOT NULL`
          : sql``}
        ${searchPattern ? sql`
          AND (
            t.title ~* ${searchPattern}
            OR t.abstract ~* ${searchPattern}
            OR EXISTS (
              SELECT 1 FROM ${sql(getSchoolTableIdentifier("thesis_authors"))} AS a
              WHERE a.thesis_id = t.id AND a.display_name ~* ${searchPattern}
            )
            OR EXISTS (
              SELECT 1 FROM ${sql(getSchoolTableIdentifier("thesis_tags"))} AS tag
              WHERE tag.thesis_id = t.id AND tag.tag ~* ${searchPattern}
            )
          )
        ` : sql``}
        ${filters.department?.length ? sql`AND t.department IN ${sql(filters.department)}` : sql``}
        ${filters.study_type?.length ? sql`AND t.study_type IN ${sql(filters.study_type)}` : sql``}
        ${filters.year_from !== undefined ? sql`AND t.year >= ${filters.year_from}` : sql``}
        ${filters.year_to !== undefined ? sql`AND t.year <= ${filters.year_to}` : sql``}
        ${researchAreaPattern ? sql`AND t.research_area ~ ${researchAreaPattern}` : sql``}
        ${tags.length ? sql`
          AND (
            SELECT count(DISTINCT tag.tag)
            FROM ${sql(getSchoolTableIdentifier("thesis_tags"))} AS tag
            WHERE tag.thesis_id = t.id AND tag.tag IN ${sql(tags)}
          ) = ${tags.length}
        ` : sql``}
    ), page_ids AS (
      SELECT id FROM matching
      ORDER BY year DESC, id DESC
      LIMIT ${limit} OFFSET ${offset}
    ), cards AS (
      SELECT t.id, t.title, t.year, t.abstract, t.department, t.research_area,
             t.study_type, t.review_status, t.project_progress,
        ${publicReleaseEnabled ? sql`t.public_released_at::text AS public_released_at, t.public_released_by,` : sql``}
        (
          SELECT jsonb_agg(jsonb_build_object(
            'id', a.id, 'user_id', a.user_id, 'display_name', a.display_name,
            'contribution_role', a.contribution_role, 'sort_order', a.sort_order
          ) ORDER BY CASE WHEN a.contribution_role = 'author' THEN 0 ELSE 1 END, a.sort_order NULLS LAST, a.id)
          FROM ${sql(getSchoolTableIdentifier("thesis_authors"))} AS a
          WHERE a.thesis_id = t.id
        ) AS thesis_authors,
        (
          SELECT jsonb_agg(jsonb_build_object('tag', tag.tag) ORDER BY tag.id)
          FROM ${sql(getSchoolTableIdentifier("thesis_tags"))} AS tag
          WHERE tag.thesis_id = t.id
        ) AS thesis_tags
      FROM page_ids
      JOIN ${sql(getSchoolTableIdentifier("theses"))} AS t ON t.id = page_ids.id
    )
    SELECT (SELECT count(*)::text FROM matching) AS total_count,
      COALESCE(
        (SELECT jsonb_agg(to_jsonb(cards) ORDER BY year DESC, id DESC) FROM cards),
        '[]'::jsonb
      ) AS items
  `;

  const count = Number(result?.total_count);
  if (!result || !Number.isSafeInteger(count) || result.items.some((row) =>
    !Number.isSafeInteger(row.id) || row.thesis_authors?.some((author) => !Number.isSafeInteger(author.id)),
  )) {
    throw new Error("The DCISM browse result exceeds the supported numeric range.");
  }

  return { rows: result.items, count };
}

export async function querySchoolBrowseYears(
  progress: ProjectProgress[],
  visibilityScope: SchoolBrowseVisibilityScope = "public_only",
): Promise<number[]> {
  if (progress.length === 0) return [];
  const sql = getSchoolPool();
  const rows = await sql<{ year: number }[]>`
    SELECT DISTINCT t.year FROM ${sql(getSchoolTableIdentifier("theses"))} AS t
    WHERE t.review_status = 'accepted' AND t.project_progress IN ${sql(progress)}
    ${isSchoolPublicReleaseEnabled() && visibilityScope === "public_only"
      ? sql`AND t.public_released_at IS NOT NULL AND t.public_released_by IS NOT NULL`
      : sql``}
    ORDER BY t.year DESC
  `;
  return rows.map((row) => row.year);
}
