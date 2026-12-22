-- Read-only staging preflight for the study progress and public release plan.
-- Run against the existing DCISM staging database as the scratch schema owner.
-- Share catalog metadata and aggregate counts only.

SELECT
  current_database() AS database_name,
  to_regnamespace('alexandria_scratch') IS NOT NULL AS scratch_schema_exists,
  to_regnamespace('alexandria_prod_db') IS NULL AS production_schema_absent,
  to_regclass('alexandria_scratch.theses') IS NOT NULL AS theses_exists,
  to_regclass('alexandria_scratch.thesis_files') IS NOT NULL AS files_exists,
  to_regclass('alexandria_scratch.thesis_review_comments') IS NOT NULL AS comments_exists,
  to_regclass('alexandria_scratch.thesis_audits') IS NOT NULL AS audits_exists;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'alexandria_scratch'
  AND (
    (table_name = 'theses' AND column_name IN (
      'id', 'study_type', 'project_progress', 'review_status', 'year',
      'proposal_approved_on', 'completed_on', 'conference_presented_on',
      'publication_date', 'publication_link', 'conference', 'deployment_link',
      'public_released_at', 'public_released_by', 'submitted_by_user_id'
    ))
    OR (table_name = 'thesis_review_comments' AND column_name = 'field_key')
    OR (table_name = 'thesis_audits' AND column_name IN ('event', 'changed_by_user_id', 'change_details'))
  )
ORDER BY table_name, ordinal_position;

SELECT
  c.relname AS relation,
  constraint_record.conname AS constraint_name,
  pg_catalog.pg_get_constraintdef(constraint_record.oid) AS definition,
  constraint_record.convalidated AS validated
FROM pg_catalog.pg_constraint AS constraint_record
JOIN pg_catalog.pg_class AS c ON c.oid = constraint_record.conrelid
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'alexandria_scratch'
  AND c.relname IN ('theses', 'thesis_files', 'thesis_review_comments', 'thesis_audits')
ORDER BY relation, constraint_name;

SELECT tablename, indexname, indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'alexandria_scratch'
  AND tablename IN ('theses', 'thesis_files')
ORDER BY tablename, indexname;

SELECT event_object_table, trigger_name, action_timing, event_manipulation, action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'alexandria_scratch'
  AND event_object_table IN ('theses', 'thesis_files', 'thesis_review_comments', 'thesis_audits')
ORDER BY event_object_table, trigger_name, event_manipulation;

SELECT grantee, table_name, string_agg(DISTINCT privilege_type, ', ' ORDER BY privilege_type) AS table_privileges
FROM information_schema.table_privileges
WHERE table_schema = 'alexandria_scratch'
  AND table_name IN ('theses', 'thesis_files', 'thesis_review_comments', 'thesis_audits')
GROUP BY grantee, table_name
ORDER BY grantee, table_name;

SELECT grantee, string_agg(column_name, ', ' ORDER BY column_name) AS thesis_update_columns
FROM information_schema.column_privileges
WHERE table_schema = 'alexandria_scratch'
  AND table_name = 'theses' AND privilege_type = 'UPDATE'
GROUP BY grantee
ORDER BY grantee;

-- Continue in the confirmed staging database after the catalog checks.
SELECT
  study_type,
  project_progress,
  review_status,
  count(*) AS records,
  count(*) FILTER (WHERE publication_date IS NOT NULL) AS legacy_publication_date_present,
  count(*) FILTER (WHERE nullif(btrim(conference), '') IS NOT NULL) AS conference_present,
  count(*) FILTER (WHERE nullif(btrim(deployment_link), '') IS NOT NULL) AS deployment_link_present,
  count(*) FILTER (WHERE EXISTS (
    SELECT 1
    FROM alexandria_scratch.thesis_files AS f
    WHERE f.thesis_id = t.id AND f.is_primary AND f.content_type = 'application/pdf'
  )) AS primary_pdf_present
FROM alexandria_scratch.theses AS t
GROUP BY study_type, project_progress, review_status
ORDER BY study_type, project_progress, review_status;
