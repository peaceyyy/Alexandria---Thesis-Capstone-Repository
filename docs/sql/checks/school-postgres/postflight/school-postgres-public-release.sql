-- Read-only postflight after add-scratch-public-release.sql.
-- Run against the confirmed DCISM staging database as the scratch schema owner.

SELECT
  current_database() = 's24103175_alexandria' AS expected_staging_database,
  to_regnamespace('alexandria_scratch') IS NOT NULL AS scratch_schema_exists,
  to_regnamespace('alexandria_prod_db') IS NULL AS production_schema_absent;

WITH expected(column_name, data_type) AS (
  VALUES
    ('completed_on', 'date'),
    ('conference_presented_on', 'date'),
    ('public_released_at', 'timestamp with time zone'),
    ('public_released_by', 'uuid')
)
SELECT
  expected.column_name,
  columns.data_type,
  COALESCE(
    columns.data_type = expected.data_type
    AND columns.is_nullable = 'YES'
    AND columns.column_default IS NULL,
    false
  ) AS matches_expected
FROM expected
LEFT JOIN information_schema.columns AS columns
  ON columns.table_schema = 'alexandria_scratch'
  AND columns.table_name = 'theses'
  AND columns.column_name = expected.column_name
ORDER BY expected.column_name;

WITH expected(relation, constraint_name) AS (
  VALUES
    ('alexandria_scratch.theses'::regclass, 'theses_project_progress_check'),
    ('alexandria_scratch.theses'::regclass, 'theses_public_release_check'),
    ('alexandria_scratch.thesis_review_comments'::regclass, 'thesis_review_comments_field_key_check'),
    ('alexandria_scratch.thesis_audits'::regclass, 'thesis_audits_event_check')
)
SELECT
  expected.relation,
  expected.constraint_name,
  COALESCE(c.convalidated, false) AS validated,
  pg_catalog.pg_get_constraintdef(c.oid) AS definition
FROM expected
LEFT JOIN pg_catalog.pg_constraint AS c
  ON c.conrelid = expected.relation
  AND c.conname = expected.constraint_name
  AND c.contype = 'c'
ORDER BY expected.constraint_name;

WITH release_columns(column_name) AS (
  VALUES
    ('completed_on'),
    ('conference_presented_on'),
    ('public_released_at'),
    ('public_released_by')
), target_roles(role_name) AS (
  VALUES ('s24103175_alexandria_browse'), ('s24103175_alexandria_write')
)
SELECT
  target_roles.role_name,
  COALESCE(r.rolcanlogin, false) AS can_login,
  (SELECT bool_and(has_column_privilege(r.oid, 'alexandria_scratch.theses', column_name, 'SELECT'))
   FROM release_columns) AS can_read_release_columns,
  (SELECT bool_and(has_column_privilege(r.oid, 'alexandria_scratch.theses', column_name, 'UPDATE'))
   FROM release_columns) AS can_update_all_release_columns,
  (SELECT bool_or(has_column_privilege(r.oid, 'alexandria_scratch.theses', column_name, 'UPDATE'))
   FROM release_columns) AS can_update_any_release_column,
  has_table_privilege(r.oid, 'alexandria_scratch.theses', 'INSERT') AS can_insert_theses,
  has_table_privilege(r.oid, 'alexandria_scratch.theses', 'DELETE, TRUNCATE') AS can_delete_or_truncate_theses
FROM target_roles
LEFT JOIN pg_catalog.pg_roles AS r ON r.rolname = target_roles.role_name
ORDER BY target_roles.role_name;

SELECT
  count(*) AS thesis_count,
  count(*) FILTER (WHERE project_progress = 'in_progress') AS in_progress_count,
  count(*) FILTER (WHERE public_released_at IS NOT NULL) AS public_release_count,
  count(*) FILTER (
    WHERE completed_on IS NOT NULL OR conference_presented_on IS NOT NULL
      OR public_released_at IS NOT NULL OR public_released_by IS NOT NULL
  ) AS rows_with_new_release_data
FROM alexandria_scratch.theses;
