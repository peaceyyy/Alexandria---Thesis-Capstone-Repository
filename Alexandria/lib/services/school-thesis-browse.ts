import "server-only";

import { headers } from "next/headers";
import postgres from "postgres";
import { cache } from "react";
import type { ProjectProgress } from "../domain/progress-policy";
import type { ThesisBrowseFilters, ThesisCardQueryRow } from "./types";

const STAGING_HOST = "alexandria-staging.dcism.org";
const LOCALHOST_DEV_HOST_PATTERN = /^((localhost|127\.0\.0\.1|\[::1\])(:\d+)?)$/;
const DEFAULT_POSTGRES_HOST = "localhost";
const DEFAULT_POSTGRES_PORT = 5432;

export const isSchoolThesisBrowseEnabled = cache(async () => {
  if (process.env.DCISM_POSTGRES_BROWSE_ENABLED !== "true") return false;

  const host = (await headers()).get("host")?.toLowerCase();
  if (!host) return false;
  if (host === STAGING_HOST || host === `${STAGING_HOST}:443`) {
    return true;
  }

  if (
    process.env.NODE_ENV !== "production" &&
    process.env.DCISM_POSTGRES_ALLOW_LOCALHOST === "true"
  ) {
    return LOCALHOST_DEV_HOST_PATTERN.test(host);
  }

  return false;
});

/**
 * Resolve the DCISM PostgreSQL host and port from environment variables.
 * Blank values fall back to localhost:5432; non-empty invalid values throw.
 */
export function getSchoolPostgresTarget(): { host: string; port: number } {
  const rawHost = process.env.DCISM_POSTGRES_HOST?.trim();
  let host = DEFAULT_POSTGRES_HOST;
  if (rawHost) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawHost) || /[\s/]/.test(rawHost)) {
      throw new Error(
        "DCISM_POSTGRES_HOST must be a bare hostname or IP without a protocol or path.",
      );
    }
    host = rawHost;
  }

  const rawPort = process.env.DCISM_POSTGRES_PORT?.trim();
  let port = DEFAULT_POSTGRES_PORT;
  if (rawPort) {
    if (!/^\d+$/.test(rawPort)) {
      throw new Error("DCISM_POSTGRES_PORT must be a base-10 integer between 1 and 65535.");
    }
    const parsedPort = Number(rawPort);
    if (!Number.isSafeInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error("DCISM_POSTGRES_PORT must be a base-10 integer between 1 and 65535.");
    }
    port = parsedPort;
  }

  return { host, port };
}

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
      application_name: "alexandria-staging-browse",
      options: "-c default_transaction_read_only=on -c statement_timeout=5000",
    },
  });
  return pool;
}

export async function querySchoolTheses(
  filters: ThesisBrowseFilters,
  progress: ProjectProgress[],
  offset: number,
  limit: number,
): Promise<{ rows: ThesisCardQueryRow[]; count: number }> {
  const sql = getSchoolPool();
  const { searchPattern, researchAreaPattern, tags } = filters;

  // The page and its exact count share one visibility scope and one SQL snapshot.
  // Load complete author and tag lists only for the cards on the requested page.
  const [result] = await sql<{ total_count: string; items: ThesisCardQueryRow[] }[]>`
    WITH matching AS (
      SELECT t.id, t.year
      FROM alexandria_scratch.theses AS t
      WHERE t.review_status = 'accepted'
        AND t.project_progress IN ${sql(progress)}
        ${searchPattern ? sql`
          AND (
            t.title ~* ${searchPattern}
            OR t.abstract ~* ${searchPattern}
            OR EXISTS (
              SELECT 1 FROM alexandria_scratch.thesis_authors AS a
              WHERE a.thesis_id = t.id AND a.display_name ~* ${searchPattern}
            )
            OR EXISTS (
              SELECT 1 FROM alexandria_scratch.thesis_tags AS tag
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
            FROM alexandria_scratch.thesis_tags AS tag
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
        (
          SELECT jsonb_agg(jsonb_build_object(
            'id', a.id, 'user_id', a.user_id, 'display_name', a.display_name,
            'contribution_role', a.contribution_role, 'sort_order', a.sort_order
          ) ORDER BY a.sort_order NULLS LAST, a.id)
          FROM alexandria_scratch.thesis_authors AS a
          WHERE a.thesis_id = t.id
        ) AS thesis_authors,
        (
          SELECT jsonb_agg(jsonb_build_object('tag', tag.tag) ORDER BY tag.id)
          FROM alexandria_scratch.thesis_tags AS tag
          WHERE tag.thesis_id = t.id
        ) AS thesis_tags
      FROM page_ids
      JOIN alexandria_scratch.theses AS t ON t.id = page_ids.id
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
