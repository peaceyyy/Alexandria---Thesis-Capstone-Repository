-- Run on the DCISM scratch database after obtaining a separate school-issued login.
-- Replace the placeholder with that exact login name. Do not put a password here.
WITH candidate(login_name) AS (
  VALUES ('REPLACE_WITH_APPROVED_BROWSE_LOGIN')
),
browse_tables(relation) AS (
  VALUES
    ('alexandria_scratch.theses'::regclass),
    ('alexandria_scratch.thesis_authors'::regclass),
    ('alexandria_scratch.thesis_tags'::regclass)
)
SELECT
  r.oid IS NOT NULL AS role_exists,
  r.rolcanlogin AS can_login,
  has_database_privilege(r.oid, current_database(), 'CONNECT') AS can_connect,
  (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
    AS has_admin_privileges,
  pg_has_role(r.oid, d.datdba, 'MEMBER')
    OR pg_has_role(r.oid, n.nspowner, 'MEMBER') AS is_scratch_owner_or_member,
  has_schema_privilege(r.oid, n.oid, 'CREATE') AS can_create_in_scratch,
  (
    SELECT bool_or(
      has_table_privilege(r.oid, relation::oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
      OR has_any_column_privilege(r.oid, relation::oid, 'INSERT, UPDATE')
    )
    FROM browse_tables
  ) AS can_write_browse_tables,
  has_any_column_privilege(r.oid, 'alexandria_scratch.profile_links', 'SELECT')
    AS can_read_profile_links
FROM candidate AS s
JOIN pg_catalog.pg_database AS d ON d.datname = current_database()
JOIN pg_catalog.pg_namespace AS n ON n.nspname = 'alexandria_scratch'
LEFT JOIN pg_catalog.pg_roles AS r ON r.rolname = s.login_name;
