-- Least-privilege write grants for alexandria_prod_db.
-- Preconditions:
--   1. create-prod-schema.sql succeeded.
--   2. preflight/prod-login-candidates.sql and preflight/prod-owner-grant-check.sql passed.
--   3. Replace both placeholders once with the approved dedicated prod write and browse logins.
--      No passwords belong in this file.
-- Scope:
--   - USAGE on schema alexandria_prod_db.
--   - theses: SELECT, INSERT; UPDATE on the 20 mutable columns only (excludes id,
--     submitted_by_user_id, request_id, created_at; no DELETE/TRUNCATE).
--   - thesis_authors, thesis_tags: SELECT, INSERT, DELETE (no UPDATE/TRUNCATE).
--   - thesis_files: SELECT, INSERT; UPDATE (is_primary) only (no DELETE/TRUNCATE).
--   - thesis_review_comments: SELECT, INSERT, DELETE;
--     UPDATE (addressed_at, addressed_by_user_id, member_revised_at) only.
--   - thesis_audits: SELECT, INSERT (append-only; no UPDATE/DELETE/TRUNCATE).
--   - All 6 *_id_seq sequences: USAGE, SELECT.
--   - Keeps the prod browse login strictly read-only and separate.
BEGIN;

DO $grant$
DECLARE
  write_login constant text := 'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN';
  browse_login constant text := 'REPLACE_WITH_APPROVED_PROD_BROWSE_LOGIN';
  write_role pg_catalog.pg_roles%ROWTYPE;
  db_owner oid;
  prod_owner oid;
BEGIN
  IF write_login = 'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN'
    OR browse_login = 'REPLACE_WITH_APPROVED_PROD_BROWSE_LOGIN'
  THEN
    RAISE EXCEPTION 'Set both approved DCISM prod login placeholders before applying this grant';
  END IF;

  IF write_login = browse_login THEN
    RAISE EXCEPTION 'The prod write login must be distinct from the prod browse login';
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

  SELECT * INTO write_role
  FROM pg_catalog.pg_roles
  WHERE rolname = write_login;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role % does not exist', write_login;
  END IF;

  IF NOT write_role.rolcanlogin
    OR write_role.rolsuper
    OR write_role.rolcreaterole
    OR write_role.rolcreatedb
    OR write_role.rolreplication
    OR write_role.rolbypassrls
    OR pg_has_role(write_role.oid, db_owner, 'MEMBER')
    OR pg_has_role(write_role.oid, prod_owner, 'MEMBER')
    OR has_schema_privilege(write_role.oid, 'alexandria_prod_db', 'CREATE')
  THEN
    RAISE EXCEPTION 'The prod write login must be separate from DB/schema owners and have no admin or CREATE privileges';
  END IF;

  IF NOT has_database_privilege(write_role.oid, current_database(), 'CONNECT') THEN
    RAISE EXCEPTION 'Ask DCISM to grant % CONNECT on database %', write_login, current_database();
  END IF;

  EXECUTE format('GRANT USAGE ON SCHEMA alexandria_prod_db TO %I', write_login);

  EXECUTE format(
    'GRANT SELECT, INSERT ON TABLE alexandria_prod_db.theses TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT UPDATE (title, abstract, department, year, research_area, study_type, review_status, project_progress, proposal_approved_on, completed_on, conference_presented_on, publication_date, publication_link, deployment_link, conference, recommendations, lessons_learned, public_released_at, public_released_by, updated_at) ON TABLE alexandria_prod_db.theses TO %I',
    write_login
  );

  EXECUTE format(
    'GRANT SELECT, INSERT, DELETE ON TABLE alexandria_prod_db.thesis_authors, alexandria_prod_db.thesis_tags TO %I',
    write_login
  );

  EXECUTE format(
    'GRANT SELECT, INSERT ON TABLE alexandria_prod_db.thesis_files TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT UPDATE (is_primary) ON TABLE alexandria_prod_db.thesis_files TO %I',
    write_login
  );

  EXECUTE format(
    'GRANT SELECT, INSERT, DELETE ON TABLE alexandria_prod_db.thesis_review_comments TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT UPDATE (addressed_at, addressed_by_user_id, member_revised_at) ON TABLE alexandria_prod_db.thesis_review_comments TO %I',
    write_login
  );

  EXECUTE format(
    'GRANT SELECT, INSERT ON TABLE alexandria_prod_db.thesis_audits TO %I',
    write_login
  );

  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE alexandria_prod_db.theses_id_seq, alexandria_prod_db.thesis_authors_id_seq, alexandria_prod_db.thesis_tags_id_seq, alexandria_prod_db.thesis_files_id_seq, alexandria_prod_db.thesis_review_comments_id_seq, alexandria_prod_db.thesis_audits_id_seq TO %I',
    write_login
  );
END;
$grant$;

COMMIT;
