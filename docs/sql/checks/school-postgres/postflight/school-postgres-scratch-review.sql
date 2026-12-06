-- Read-only postflight after add-scratch-review-tables.sql and grant-scratch-review-write.sql.
-- Replace the placeholder with the same approved non-owner write login.
WITH target_role AS (
  SELECT oid, rolcanlogin
  FROM pg_catalog.pg_roles
  WHERE rolname = 'REPLACE_WITH_APPROVED_WRITE_LOGIN'
)
SELECT
  to_regclass('alexandria_scratch.thesis_review_comments') IS NOT NULL AS comments_table_exists,
  to_regclass('alexandria_scratch.thesis_audits') IS NOT NULL AS audits_table_exists,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'alexandria_scratch.thesis_review_comments'::regclass
      AND c.contype = 'f'
      AND c.confrelid = 'alexandria_scratch.theses'::regclass
      AND c.convalidated
  ) AS comments_fk_validated,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS c
    WHERE c.conrelid = 'alexandria_scratch.thesis_audits'::regclass
      AND c.contype = 'f'
      AND c.confrelid = 'alexandria_scratch.theses'::regclass
      AND c.convalidated
  ) AS audits_fk_validated,
  NOT has_table_privilege('public', 'alexandria_scratch.thesis_review_comments', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    AND NOT has_table_privilege('public', 'alexandria_scratch.thesis_audits', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    AS no_public_table_grants,
  r.rolcanlogin AS write_can_login,
  has_table_privilege(r.oid, 'alexandria_scratch.thesis_review_comments', 'SELECT, INSERT')
    AND has_table_privilege(r.oid, 'alexandria_scratch.thesis_audits', 'SELECT, INSERT')
    AS write_can_read_insert_review_tables,
  has_column_privilege(r.oid, 'alexandria_scratch.theses', 'review_status', 'UPDATE')
    AND has_column_privilege(r.oid, 'alexandria_scratch.thesis_files', 'is_primary', 'UPDATE')
    AND has_column_privilege(r.oid, 'alexandria_scratch.thesis_review_comments', 'member_revised_at', 'UPDATE')
    AS write_has_scoped_updates,
  has_table_privilege(r.oid, 'alexandria_scratch.thesis_authors', 'DELETE')
    AND has_table_privilege(r.oid, 'alexandria_scratch.thesis_tags', 'DELETE')
    AS write_can_replace_authors_tags,
  (
    has_column_privilege(r.oid, 'alexandria_scratch.theses', 'submitted_by_user_id', 'UPDATE')
    OR has_column_privilege(r.oid, 'alexandria_scratch.theses', 'request_id', 'UPDATE')
    OR has_table_privilege(r.oid, 'alexandria_scratch.theses', 'DELETE, TRUNCATE')
    OR has_table_privilege(r.oid, 'alexandria_scratch.thesis_files', 'DELETE, TRUNCATE')
    OR has_table_privilege(r.oid, 'alexandria_scratch.thesis_audits', 'UPDATE, DELETE, TRUNCATE')
  ) AS write_has_unexpected_privileges,
  has_sequence_privilege(r.oid, 'alexandria_scratch.thesis_review_comments_id_seq', 'USAGE, SELECT')
    AND has_sequence_privilege(r.oid, 'alexandria_scratch.thesis_audits_id_seq', 'USAGE, SELECT')
    AS write_can_use_review_sequences,
  has_any_column_privilege(r.oid, 'alexandria_scratch.profile_links', 'SELECT')
    AS write_can_read_profile_links
FROM target_role AS r;
