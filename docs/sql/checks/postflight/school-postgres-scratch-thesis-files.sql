-- Read-only postflight after add-scratch-thesis-files.sql and grant-scratch-thesis-files-browse.sql.
-- Replace the placeholder with the same approved non-owner browse login.
WITH target_role AS (
  SELECT oid, rolcanlogin
  FROM pg_catalog.pg_roles
  WHERE rolname = 'REPLACE_WITH_APPROVED_BROWSE_LOGIN'
)
SELECT
  to_regclass('alexandria_scratch.thesis_files') IS NOT NULL AS table_exists,
  (SELECT count(*) FROM alexandria_scratch.thesis_files) AS row_count,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'alexandria_scratch.thesis_files'::regclass
      AND c.contype = 'f'
      AND c.confrelid = 'alexandria_scratch.theses'::regclass
      AND c.convalidated
  ) AS validated_thesis_fk,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'alexandria_scratch'
      AND tablename = 'thesis_files'
      AND indexname = 'thesis_files_one_primary_idx'
  ) AS has_primary_unique_index,
  NOT has_table_privilege('public', 'alexandria_scratch.thesis_files', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
    AS no_public_table_grants,
  NOT has_sequence_privilege('public', 'alexandria_scratch.thesis_files_id_seq', 'USAGE, SELECT, UPDATE')
    AS no_public_sequence_grants,
  r.rolcanlogin AS browse_can_login,
  has_table_privilege(r.oid, 'alexandria_scratch.thesis_files', 'SELECT') AS browse_can_read_files,
  (
    has_table_privilege(r.oid, 'alexandria_scratch.thesis_files', 'INSERT, UPDATE, DELETE, TRUNCATE')
    OR has_any_column_privilege(r.oid, 'alexandria_scratch.thesis_files', 'INSERT, UPDATE')
  ) AS browse_can_write_files,
  has_sequence_privilege(r.oid, 'alexandria_scratch.thesis_files_id_seq', 'USAGE, SELECT, UPDATE')
    AS browse_has_sequence_grant,
  has_any_column_privilege(r.oid, 'alexandria_scratch.profile_links', 'SELECT')
    AS browse_can_read_profile_links
FROM target_role AS r;
