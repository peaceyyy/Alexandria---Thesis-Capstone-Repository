-- Read-only preflight. Run BEFORE create-prod-schema.sql on the confirmed DCISM production database.
-- Inspects server version, privileges, existing schemas/tables/extensions, and confirms clean slate.
SELECT
  current_database() AS current_database,
  current_user AS current_user,
  current_setting('server_version') AS server_version,
  has_schema_privilege(current_user, 'public', 'USAGE') AS can_use_public,
  has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_in_public,
  has_database_privilege(current_user, current_database(), 'CREATE')
    AS can_create_schema,
  ARRAY(
    SELECT c.relname::text
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    ORDER BY c.relname
  ) AS public_relations,
  ARRAY(
    SELECT n.nspname::text
    FROM pg_catalog.pg_namespace AS n
    WHERE n.nspname IN ('auth', 'storage')
    ORDER BY n.nspname
  ) AS auth_storage_schemas,
  ARRAY(
    SELECT e.extname::text
    FROM pg_catalog.pg_extension AS e
    ORDER BY e.extname
  ) AS installed_extensions,
  -- Expect false before running create-prod-schema.sql.
  to_regnamespace('alexandria_prod_db') IS NOT NULL AS alexandria_prod_db_exists,
  -- Informational: false confirms this database is isolated from the staging scratch schema.
  to_regnamespace('alexandria_scratch') IS NOT NULL AS alexandria_scratch_exists;
