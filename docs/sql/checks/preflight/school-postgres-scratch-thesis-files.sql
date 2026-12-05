-- Read-only preflight before creating alexandria_scratch.thesis_files.
-- Run as the scratch schema owner on the confirmed DCISM scratch database.
SELECT
  current_database() AS database_name,
  current_user AS active_user,
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'alexandria_scratch'
  ) AS has_scratch_schema,
  to_regclass('alexandria_scratch.thesis_files') IS NULL
    AS thesis_files_table_absent,
  (
    SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'alexandria_scratch.theses'::regclass
      AND a.attname = 'id'
      AND NOT a.attisdropped
  ) AS theses_id_type,
  ARRAY(
    SELECT t.id || ':' || t.title
    FROM alexandria_scratch.theses AS t
    WHERE t.title IN ('alexandria-qa Completed', 'alexandria-qa Member WIP')
    ORDER BY t.id
  ) AS target_fixture_theses;
