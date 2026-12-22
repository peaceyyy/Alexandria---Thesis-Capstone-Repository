-- Least-privilege read-only browse grants for alexandria_prod_db.
-- Preconditions:
--   1. create-prod-schema.sql succeeded.
--   2. preflight/prod-login-candidates.sql and preflight/prod-owner-grant-check.sql passed.
--   3. Replace the placeholder once with the approved dedicated prod browse login.
--      No passwords belong in this file.
-- Scope:
--   - USAGE on schema alexandria_prod_db.
--   - SELECT on theses, thesis_authors, thesis_tags, thesis_files ONLY.
--   - Explicitly NO access to thesis_review_comments, thesis_audits, sequences, or writes.
BEGIN;

DO $grant$
DECLARE
  browse_login constant text := 'REPLACE_WITH_APPROVED_PROD_BROWSE_LOGIN';
  browse_role pg_catalog.pg_roles%ROWTYPE;
  db_owner oid;
  prod_owner oid;
BEGIN
  IF browse_login = '' OR browse_login LIKE 'REPLACE\_WITH\_%' ESCAPE '\' THEN
    RAISE EXCEPTION 'Set the approved DCISM prod browse login before applying this grant';
  END IF;

  SELECT nspowner INTO prod_owner
  FROM pg_catalog.pg_namespace
  WHERE nspname = 'alexandria_prod_db';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Schema alexandria_prod_db does not exist; run create-prod-schema.sql first';
  END IF;

  SELECT datdba INTO STRICT db_owner
  FROM pg_catalog.pg_database
  WHERE datname = current_database();

  SELECT * INTO browse_role
  FROM pg_catalog.pg_roles
  WHERE rolname = browse_login;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role % does not exist', browse_login;
  END IF;

  IF NOT browse_role.rolcanlogin
    OR browse_role.rolsuper
    OR browse_role.rolcreaterole
    OR browse_role.rolcreatedb
    OR browse_role.rolreplication
    OR browse_role.rolbypassrls
    OR pg_has_role(browse_role.oid, db_owner, 'MEMBER')
    OR pg_has_role(browse_role.oid, prod_owner, 'MEMBER')
    OR has_schema_privilege(browse_role.oid, 'alexandria_prod_db', 'CREATE')
  THEN
    RAISE EXCEPTION 'The prod browse login must be separate from DB/schema owners and have no admin or CREATE privileges';
  END IF;

  IF NOT has_database_privilege(browse_role.oid, current_database(), 'CONNECT') THEN
    RAISE EXCEPTION 'Ask DCISM to grant % CONNECT on database %', browse_login, current_database();
  END IF;

  EXECUTE format('GRANT USAGE ON SCHEMA alexandria_prod_db TO %I', browse_login);
  EXECUTE format(
    'GRANT SELECT ON TABLE alexandria_prod_db.theses, alexandria_prod_db.thesis_authors, alexandria_prod_db.thesis_tags, alexandria_prod_db.thesis_files TO %I',
    browse_login
  );
END;
$grant$;

COMMIT;
