-- Draft for human review. Apply only on the confirmed DCISM scratch database
-- after add-scratch-review-tables.sql succeeds.
-- Replace the placeholder once with the approved non-owner write login.
-- Grants narrow Slice 3 review, correction, and PDF replacement privileges while keeping
-- the browse login read-only and leaving profile_links ungranted.
BEGIN;

DO $grant$
DECLARE
  write_login constant text := 's24103175_alexandria_write';
  write_role pg_catalog.pg_roles%ROWTYPE;
  scratch_owner oid;
BEGIN
  IF write_login = 'REPLACE_WITH_APPROVED_WRITE_LOGIN' THEN
    RAISE EXCEPTION 'Set the approved DCISM write login before applying this grant';
  END IF;

  SELECT * INTO STRICT write_role FROM pg_catalog.pg_roles WHERE rolname = write_login;
  SELECT nspowner INTO STRICT scratch_owner
  FROM pg_catalog.pg_namespace WHERE nspname = 'alexandria_scratch';

  IF NOT write_role.rolcanlogin OR write_role.rolsuper OR write_role.rolcreaterole
    OR write_role.rolcreatedb OR write_role.rolreplication OR write_role.rolbypassrls
    OR pg_has_role(write_role.oid, scratch_owner, 'MEMBER')
    OR has_schema_privilege(write_role.oid, 'alexandria_scratch', 'CREATE')
  THEN
    RAISE EXCEPTION 'The write login must be separate from the schema owner and have no admin privileges';
  END IF;

  IF NOT has_database_privilege(write_role.oid, current_database(), 'CONNECT')
    OR NOT has_schema_privilege(write_role.oid, 'alexandria_scratch', 'USAGE')
  THEN
    RAISE EXCEPTION 'The write login must have CONNECT and USAGE on alexandria_scratch';
  END IF;

  EXECUTE format(
    'GRANT UPDATE (title, abstract, department, year, research_area, study_type, review_status, project_progress, proposal_approved_on, publication_date, publication_link, deployment_link, conference, recommendations, lessons_learned, updated_at) ON TABLE alexandria_scratch.theses TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT DELETE ON TABLE alexandria_scratch.thesis_authors, alexandria_scratch.thesis_tags TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT UPDATE (is_primary) ON TABLE alexandria_scratch.thesis_files TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT SELECT, INSERT ON TABLE alexandria_scratch.thesis_review_comments, alexandria_scratch.thesis_audits TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT DELETE ON TABLE alexandria_scratch.thesis_review_comments TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT UPDATE (addressed_at, addressed_by_user_id, member_revised_at) ON TABLE alexandria_scratch.thesis_review_comments TO %I',
    write_login
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE alexandria_scratch.thesis_review_comments_id_seq, alexandria_scratch.thesis_audits_id_seq TO %I',
    write_login
  );
END;
$grant$;

COMMIT;
