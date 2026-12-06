-- Replace the placeholder with the same approved DCISM browse login.
-- Run in Adminer on the confirmed scratch database after the grant.
WITH target_role AS (
  SELECT oid, rolcanlogin
  FROM pg_catalog.pg_roles
  WHERE rolname = 'REPLACE_WITH_APPROVED_BROWSE_LOGIN'
),
browse_tables(relation) AS (
  VALUES
    ('alexandria_scratch.theses'::regclass),
    ('alexandria_scratch.thesis_authors'::regclass),
    ('alexandria_scratch.thesis_tags'::regclass)
)
SELECT
  r.rolcanlogin AS can_login,
  has_database_privilege(r.oid, current_database(), 'CONNECT') AS can_connect,
  has_schema_privilege(r.oid, 'alexandria_scratch', 'USAGE') AS can_use_scratch,
  (
    SELECT bool_and(has_table_privilege(r.oid, relation, 'SELECT'))
    FROM browse_tables
  ) AS can_read_all_browse_tables,
  has_schema_privilege(r.oid, 'alexandria_scratch', 'CREATE') AS can_create_in_scratch,
  (
    SELECT bool_or(
      has_table_privilege(r.oid, relation, 'INSERT, UPDATE, DELETE, TRUNCATE')
      OR has_any_column_privilege(r.oid, relation, 'INSERT, UPDATE')
    )
    FROM browse_tables
  ) AS can_write_browse_tables,
  has_any_column_privilege(r.oid, 'alexandria_scratch.profile_links', 'SELECT')
    AS can_read_profile_links
FROM target_role AS r;
