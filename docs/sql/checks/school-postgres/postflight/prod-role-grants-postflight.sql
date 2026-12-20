-- Read-only postflight. Run after grant-prod-browse-login.sql and grant-prod-write-login.sql.
-- Replace both placeholders with the approved dedicated prod browse and write login names.
-- Do not put passwords here.
-- Note: comma-separated privileges in has_*_privilege() use OR semantics in PostgreSQL,
-- so positive checks combine individual calls with AND, and negative checks use comma lists.
WITH names AS (
  SELECT
    'REPLACE_WITH_APPROVED_PROD_BROWSE_LOGIN'::text AS browse_login,
    'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN'::text  AS write_login
),
roles AS (
  SELECT
    n.browse_login,
    n.write_login,
    b.oid AS b_oid,
    b.rolcanlogin AS b_can_login,
    w.oid AS w_oid,
    w.rolcanlogin AS w_can_login,
    to_regnamespace('alexandria_scratch') AS scratch_ns_oid
  FROM names AS n
  LEFT JOIN pg_catalog.pg_roles AS b ON b.rolname = n.browse_login
  LEFT JOIN pg_catalog.pg_roles AS w ON w.rolname = n.write_login
),
all_tables(rel_oid) AS (
  VALUES
    ('alexandria_prod_db.theses'::regclass),
    ('alexandria_prod_db.thesis_authors'::regclass),
    ('alexandria_prod_db.thesis_tags'::regclass),
    ('alexandria_prod_db.thesis_files'::regclass),
    ('alexandria_prod_db.thesis_review_comments'::regclass),
    ('alexandria_prod_db.thesis_audits'::regclass)
),
all_sequences(seq_oid) AS (
  VALUES
    ('alexandria_prod_db.theses_id_seq'::regclass),
    ('alexandria_prod_db.thesis_authors_id_seq'::regclass),
    ('alexandria_prod_db.thesis_tags_id_seq'::regclass),
    ('alexandria_prod_db.thesis_files_id_seq'::regclass),
    ('alexandria_prod_db.thesis_review_comments_id_seq'::regclass),
    ('alexandria_prod_db.thesis_audits_id_seq'::regclass)
)
SELECT
  current_database() AS current_database,
  r.browse_login,
  r.write_login,
  r.browse_login <> r.write_login AS distinct_from_browse,

  -- Browse login assertions.
  r.b_oid IS NOT NULL AS browse_role_exists,
  r.b_can_login AS browse_can_login,
  has_database_privilege(r.b_oid, current_database(), 'CONNECT') AS browse_can_connect,
  has_schema_privilege(r.b_oid, 'alexandria_prod_db', 'USAGE') AS browse_can_use_schema,
  (
    has_table_privilege(r.b_oid, 'alexandria_prod_db.theses', 'SELECT')
    AND has_table_privilege(r.b_oid, 'alexandria_prod_db.thesis_authors', 'SELECT')
    AND has_table_privilege(r.b_oid, 'alexandria_prod_db.thesis_tags', 'SELECT')
    AND has_table_privilege(r.b_oid, 'alexandria_prod_db.thesis_files', 'SELECT')
  ) AS browse_can_read_4_browse_tables,
  (
    has_table_privilege(r.b_oid, 'alexandria_prod_db.thesis_review_comments', 'SELECT')
    OR has_any_column_privilege(r.b_oid, 'alexandria_prod_db.thesis_review_comments', 'SELECT')
    OR has_table_privilege(r.b_oid, 'alexandria_prod_db.thesis_audits', 'SELECT')
    OR has_any_column_privilege(r.b_oid, 'alexandria_prod_db.thesis_audits', 'SELECT')
  ) AS browse_can_read_comments_or_audits,
  has_schema_privilege(r.b_oid, 'alexandria_prod_db', 'CREATE') AS browse_can_create_in_schema,
  (
    SELECT bool_or(
      has_table_privilege(r.b_oid, t.rel_oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
      OR has_any_column_privilege(r.b_oid, t.rel_oid, 'INSERT, UPDATE')
    )
    FROM all_tables AS t
  ) AS browse_can_write_any_table,
  (
    SELECT bool_or(
      has_sequence_privilege(r.b_oid, s.seq_oid, 'USAGE, SELECT, UPDATE')
    )
    FROM all_sequences AS s
  ) AS browse_can_use_any_sequence,

  -- Write login assertions.
  r.w_oid IS NOT NULL AS write_role_exists,
  r.w_can_login AS write_can_login,
  has_database_privilege(r.w_oid, current_database(), 'CONNECT') AS write_can_connect,
  has_schema_privilege(r.w_oid, 'alexandria_prod_db', 'USAGE') AS write_can_use_schema,
  has_schema_privilege(r.w_oid, 'alexandria_prod_db', 'CREATE') AS write_can_create_in_schema,
  (
    SELECT bool_and(has_table_privilege(r.w_oid, t.rel_oid, 'SELECT'))
    FROM all_tables AS t
  ) AS write_can_read_all_6_tables,
  (
    SELECT bool_and(has_table_privilege(r.w_oid, t.rel_oid, 'INSERT'))
    FROM all_tables AS t
  ) AS write_can_insert_all_6_tables,
  (
    has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_authors', 'DELETE')
    AND has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_tags', 'DELETE')
    AND has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'DELETE')
  ) AS write_can_delete_authors_tags_comments,
  (
    has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'title', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'abstract', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'department', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'year', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'research_area', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'study_type', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'review_status', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'project_progress', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'proposal_approved_on', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'publication_date', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'publication_link', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'deployment_link', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'conference', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'recommendations', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'lessons_learned', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'updated_at', 'UPDATE')
  ) AS write_can_update_16_mutable_theses_cols,
  has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'is_primary', 'UPDATE')
    AS write_can_update_files_is_primary,
  (
    has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'addressed_at', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'addressed_by_user_id', 'UPDATE')
    AND has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'member_revised_at', 'UPDATE')
  ) AS write_can_update_comments_3_cols,
  (
    SELECT bool_and(
      has_sequence_privilege(r.w_oid, s.seq_oid, 'USAGE')
      AND has_sequence_privilege(r.w_oid, s.seq_oid, 'SELECT')
    )
    FROM all_sequences AS s
  ) AS write_can_use_all_6_sequences,
  (
    has_table_privilege(r.w_oid, 'alexandria_prod_db.theses', 'DELETE')
    OR has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'DELETE')
    OR has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_audits', 'DELETE')
  ) AS write_can_delete_theses_or_files_or_audits,
  (
    has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'submitted_by_user_id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'request_id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.theses', 'created_at', 'UPDATE')
  ) AS write_can_update_theses_immutable_cols,
  (
    has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_audits', 'UPDATE')
    OR has_any_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_audits', 'UPDATE')
  ) AS write_can_update_audits,
  (
    has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_authors', 'UPDATE')
    OR has_any_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_authors', 'UPDATE')
    OR has_table_privilege(r.w_oid, 'alexandria_prod_db.thesis_tags', 'UPDATE')
    OR has_any_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_tags', 'UPDATE')
  ) AS write_can_update_authors_or_tags,
  (
    has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'thesis_id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'storage_key', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'content_type', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'byte_size', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'checksum_sha256', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_files', 'created_at', 'UPDATE')
  ) AS write_can_update_files_other_cols,
  (
    has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'thesis_id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'field_key', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'comment', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'created_by_user_id', 'UPDATE')
    OR has_column_privilege(r.w_oid, 'alexandria_prod_db.thesis_review_comments', 'created_at', 'UPDATE')
  ) AS write_can_update_comments_other_cols,
  (
    SELECT bool_or(has_table_privilege(r.w_oid, t.rel_oid, 'TRUNCATE'))
    FROM all_tables AS t
  ) AS write_can_truncate_any,

  -- Safe cross-schema isolation check (never errors when alexandria_scratch is absent).
  r.scratch_ns_oid IS NOT NULL AS alexandria_scratch_exists,
  CASE
    WHEN r.scratch_ns_oid IS NULL THEN false
    WHEN r.b_oid IS NULL THEN NULL
    ELSE (
      has_schema_privilege(r.b_oid, r.scratch_ns_oid, 'USAGE, CREATE')
      OR coalesce((
        SELECT bool_or(
          has_table_privilege(r.b_oid, cls.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
          OR has_any_column_privilege(r.b_oid, cls.oid, 'SELECT, INSERT, UPDATE')
        )
        FROM pg_catalog.pg_class AS cls
        WHERE cls.relnamespace = r.scratch_ns_oid
          AND cls.relkind IN ('r', 'p', 'v', 'm', 'f')
      ), false)
      OR coalesce((
        SELECT bool_or(has_sequence_privilege(r.b_oid, cls.oid, 'USAGE, SELECT, UPDATE'))
        FROM pg_catalog.pg_class AS cls
        WHERE cls.relnamespace = r.scratch_ns_oid
          AND cls.relkind = 'S'
      ), false)
    )
  END AS browse_can_access_alexandria_scratch,
  CASE
    WHEN r.scratch_ns_oid IS NULL THEN false
    WHEN r.w_oid IS NULL THEN NULL
    ELSE (
      has_schema_privilege(r.w_oid, r.scratch_ns_oid, 'USAGE, CREATE')
      OR coalesce((
        SELECT bool_or(
          has_table_privilege(r.w_oid, cls.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
          OR has_any_column_privilege(r.w_oid, cls.oid, 'SELECT, INSERT, UPDATE')
        )
        FROM pg_catalog.pg_class AS cls
        WHERE cls.relnamespace = r.scratch_ns_oid
          AND cls.relkind IN ('r', 'p', 'v', 'm', 'f')
      ), false)
      OR coalesce((
        SELECT bool_or(has_sequence_privilege(r.w_oid, cls.oid, 'USAGE, SELECT, UPDATE'))
        FROM pg_catalog.pg_class AS cls
        WHERE cls.relnamespace = r.scratch_ns_oid
          AND cls.relkind = 'S'
      ), false)
    )
  END AS write_can_access_alexandria_scratch
FROM roles AS r;
