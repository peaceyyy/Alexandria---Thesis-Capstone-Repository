-- Read-only preflight. Run on the confirmed DCISM production database after DCISM provisions
-- the dedicated prod browse and write login slots (Option A).
-- Replace both placeholders with the exact approved role names. Do not put passwords here.
-- Safe to run both before and after create-prod-schema.sql, and safe whether or not
-- alexandria_scratch exists in this database.
WITH candidates(candidate_slot, login_name) AS (
  VALUES
    ('browse', 'REPLACE_WITH_APPROVED_PROD_BROWSE_LOGIN'),
    ('write',  'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN')
),
namespaces AS (
  SELECT
    to_regnamespace('alexandria_prod_db') AS prod_ns_oid,
    to_regnamespace('alexandria_scratch') AS scratch_ns_oid
),
distinctness AS (
  SELECT
    (SELECT login_name FROM candidates WHERE candidate_slot = 'browse')
      <> (SELECT login_name FROM candidates WHERE candidate_slot = 'write')
      AS distinct_logins
)
SELECT
  c.candidate_slot,
  c.login_name,
  c.login_name NOT IN (
    'REPLACE_WITH_APPROVED_PROD_BROWSE_LOGIN',
    'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN'
  ) AS placeholder_replaced,
  r.oid IS NOT NULL AS role_exists,
  r.rolcanlogin AS can_login,
  CASE
    WHEN r.oid IS NOT NULL THEN has_database_privilege(r.oid, current_database(), 'CONNECT')
  END AS can_connect,
  CASE
    WHEN r.oid IS NOT NULL THEN
      (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
  END AS has_admin_privileges,
  CASE
    WHEN r.oid IS NOT NULL THEN pg_has_role(r.oid, d.datdba, 'MEMBER')
  END AS is_db_owner_or_member,
  CASE
    WHEN r.oid IS NOT NULL AND prod_ns.oid IS NOT NULL THEN
      pg_has_role(r.oid, prod_ns.nspowner, 'MEMBER')
  END AS is_prod_schema_owner_or_member,
  dist.distinct_logins,
  ns.prod_ns_oid IS NOT NULL AS alexandria_prod_db_exists,
  CASE
    WHEN r.oid IS NOT NULL AND ns.prod_ns_oid IS NOT NULL THEN
      has_schema_privilege(r.oid, ns.prod_ns_oid, 'CREATE')
  END AS can_create_in_prod_schema,
  ns.scratch_ns_oid IS NOT NULL AS alexandria_scratch_exists,
  CASE
    WHEN ns.scratch_ns_oid IS NULL THEN false
    WHEN r.oid IS NULL THEN NULL
    ELSE (
      has_schema_privilege(r.oid, ns.scratch_ns_oid, 'USAGE, CREATE')
      OR coalesce((
        SELECT bool_or(
          has_table_privilege(r.oid, cls.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
          OR has_any_column_privilege(r.oid, cls.oid, 'SELECT, INSERT, UPDATE')
        )
        FROM pg_catalog.pg_class AS cls
        WHERE cls.relnamespace = ns.scratch_ns_oid
          AND cls.relkind IN ('r', 'p', 'v', 'm', 'f')
      ), false)
      OR coalesce((
        SELECT bool_or(
          has_sequence_privilege(r.oid, cls.oid, 'USAGE, SELECT, UPDATE')
        )
        FROM pg_catalog.pg_class AS cls
        WHERE cls.relnamespace = ns.scratch_ns_oid
          AND cls.relkind = 'S'
      ), false)
    )
  END AS can_access_alexandria_scratch
FROM candidates AS c
CROSS JOIN namespaces AS ns
CROSS JOIN distinctness AS dist
JOIN pg_catalog.pg_database AS d ON d.datname = current_database()
LEFT JOIN pg_catalog.pg_namespace AS prod_ns ON prod_ns.oid = ns.prod_ns_oid
LEFT JOIN pg_catalog.pg_roles AS r ON r.rolname = c.login_name
ORDER BY c.candidate_slot;
