-- Read-only postflight after add-scratch-upload-columns.sql and grant-scratch-upload-login.sql.
-- Replace the placeholder with the same approved non-owner write login.
WITH target_role AS (
  SELECT oid, rolcanlogin
  FROM pg_catalog.pg_roles
  WHERE rolname = 'REPLACE_WITH_APPROVED_WRITE_LOGIN'
),
upload_tables(relation) AS (
  VALUES
    ('alexandria_scratch.theses'::regclass),
    ('alexandria_scratch.thesis_authors'::regclass),
    ('alexandria_scratch.thesis_tags'::regclass),
    ('alexandria_scratch.thesis_files'::regclass)
),
upload_sequences(seq) AS (
  VALUES
    ('alexandria_scratch.theses_id_seq'::regclass),
    ('alexandria_scratch.thesis_authors_id_seq'::regclass),
    ('alexandria_scratch.thesis_tags_id_seq'::regclass),
    ('alexandria_scratch.thesis_files_id_seq'::regclass)
)
SELECT
  (
    SELECT count(*) = 6
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'alexandria_scratch.theses'::regclass
      AND a.attname IN (
        'deployment_link', 'recommendations', 'lessons_learned',
        'request_id', 'created_at', 'updated_at'
      )
      AND NOT a.attisdropped
  ) AS has_all_upload_columns,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'alexandria_scratch'
      AND tablename = 'theses'
      AND indexname = 'theses_submitter_request_id_idx'
  ) AS has_request_id_unique_index,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'alexandria_scratch'
      AND tablename = 'theses'
      AND indexname = 'theses_submitter_created_idx'
  ) AS has_submitter_created_index,
  r.rolcanlogin AS write_can_login,
  has_database_privilege(r.oid, current_database(), 'CONNECT') AS write_can_connect,
  has_schema_privilege(r.oid, 'alexandria_scratch', 'USAGE') AS write_can_use_scratch,
  has_schema_privilege(r.oid, 'alexandria_scratch', 'CREATE') AS write_can_create_in_scratch,
  (
    SELECT bool_and(
      has_table_privilege(r.oid, relation, 'SELECT')
      AND has_table_privilege(r.oid, relation, 'INSERT')
    )
    FROM upload_tables
  ) AS write_can_select_and_insert_all,
  (
    SELECT bool_or(
      has_table_privilege(r.oid, relation, 'UPDATE, DELETE, TRUNCATE')
      OR has_any_column_privilege(r.oid, relation, 'UPDATE')
    )
    FROM upload_tables
  ) AS write_has_update_or_delete,
  (
    SELECT bool_and(has_sequence_privilege(r.oid, seq, 'USAGE, SELECT'))
    FROM upload_sequences
  ) AS write_can_use_sequences,
  has_any_column_privilege(r.oid, 'alexandria_scratch.profile_links', 'SELECT')
    AS write_can_read_profile_links
FROM target_role AS r;
