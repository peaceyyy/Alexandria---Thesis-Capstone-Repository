-- Draft for human review. Apply only on the confirmed DCISM scratch database.
-- DCISM must provision and approve a separate login before this grant.
-- Replace the placeholder once with that exact role name. No passwords go here.
BEGIN;

DO $grant$
DECLARE
  browse_login constant text := 'REPLACE_WITH_APPROVED_BROWSE_LOGIN';
  browse_role pg_catalog.pg_roles%ROWTYPE;
  scratch_owner oid;
BEGIN
  IF browse_login = 'REPLACE_WITH_APPROVED_BROWSE_LOGIN' THEN
    RAISE EXCEPTION 'Set the approved DCISM browse login before applying this grant';
  END IF;

  SELECT * INTO STRICT browse_role FROM pg_catalog.pg_roles WHERE rolname = browse_login;
  SELECT nspowner INTO STRICT scratch_owner
  FROM pg_catalog.pg_namespace WHERE nspname = 'alexandria_scratch';

  IF NOT browse_role.rolcanlogin OR browse_role.rolsuper OR browse_role.rolcreaterole
    OR browse_role.rolcreatedb OR browse_role.rolreplication OR browse_role.rolbypassrls
    OR pg_has_role(browse_role.oid, scratch_owner, 'MEMBER')
    OR has_schema_privilege(browse_role.oid, 'alexandria_scratch', 'CREATE')
  THEN
    RAISE EXCEPTION 'The browse login must be separate from the schema owner and have no admin privileges';
  END IF;

  IF NOT has_database_privilege(browse_role.oid, current_database(), 'CONNECT') THEN
    RAISE EXCEPTION 'Ask DCISM to grant this login CONNECT on the scratch database';
  END IF;

  EXECUTE format('GRANT USAGE ON SCHEMA alexandria_scratch TO %I', browse_login);
  EXECUTE format(
    'GRANT SELECT ON TABLE alexandria_scratch.theses, alexandria_scratch.thesis_authors, alexandria_scratch.thesis_tags TO %I',
    browse_login
  );
END;
$grant$;

COMMIT;
