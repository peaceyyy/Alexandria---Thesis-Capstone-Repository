-- Read-only preflight before adding Slice 2 upload columns and write grants.
-- Run as the scratch schema owner (s24103175_alexandria) on s24103175_alexandria.
-- Replace the placeholder with the approved non-owner write login.
WITH target_role AS (
  SELECT oid, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls
  FROM pg_catalog.pg_roles
  WHERE rolname = 'REPLACE_WITH_APPROVED_WRITE_LOGIN'
)
SELECT
  current_database() AS database_name,
  current_user AS active_user,
  to_regclass('alexandria_scratch.theses') IS NOT NULL AS has_theses,
  to_regclass('alexandria_scratch.thesis_files') IS NOT NULL AS has_thesis_files,
  ARRAY(
    SELECT a.attname::text
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = 'alexandria_scratch.theses'::regclass
      AND a.attname IN (
        'deployment_link', 'recommendations', 'lessons_learned',
        'request_id', 'created_at', 'updated_at'
      )
      AND NOT a.attisdropped
    ORDER BY a.attname
  ) AS already_present_upload_columns,
  r.rolcanlogin AS candidate_can_login,
  has_database_privilege(r.oid, current_database(), 'CONNECT') AS candidate_can_connect,
  NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
    AS candidate_no_admin_flags,
  pg_has_role(
    r.oid,
    (SELECT nspowner FROM pg_catalog.pg_namespace WHERE nspname = 'alexandria_scratch'),
    'MEMBER'
  ) AS candidate_is_owner_member,
  has_schema_privilege(r.oid, 'alexandria_scratch', 'CREATE') AS candidate_can_create_in_scratch,
  has_any_column_privilege(r.oid, 'alexandria_scratch.profile_links', 'SELECT')
    AS candidate_can_read_profile_links
FROM target_role AS r;
