-- Production public-release migration for alexandria_prod_db.
-- Mirrors docs/sql/school-postgres/add-scratch-public-release.sql for prod.
--
-- Preconditions:
--   1. Connected as the alexandria_prod_db schema owner on the production database.
--   2. alexandria_prod_db exists and alexandria_scratch does NOT exist.
--   3. Replace REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN below with the approved
--      dedicated prod write login role before running in Adminer/psql.
--      Do NOT put passwords or secrets in this file.
--
-- Notes:
--   - Table-level SELECT and INSERT grants on theses already cover the 4 new columns.
--   - Only the column-level UPDATE grant on the prod write login needs extending.
--   - Existing prod rows receive NULL for all 4 new columns (remaining non-public
--     until staff verify release requirements and record public_released_at/by).

BEGIN;

DO $guard$
DECLARE
  write_login constant text := 'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN';
  write_role pg_catalog.pg_roles%ROWTYPE;
  db_owner oid;
  prod_owner oid;
BEGIN
  IF write_login = '' OR write_login LIKE 'REPLACE\_WITH\_%' ESCAPE '\' THEN
    RAISE EXCEPTION 'Set write_login to the approved DCISM prod write role before running this migration';
  END IF;

  IF to_regnamespace('alexandria_prod_db') IS NULL
    OR to_regnamespace('alexandria_scratch') IS NOT NULL
  THEN
    RAISE EXCEPTION 'Connect to the confirmed Alexandria production database (alexandria_prod_db present, alexandria_scratch absent)';
  END IF;

  SELECT nspowner INTO prod_owner
  FROM pg_catalog.pg_namespace
  WHERE nspname = 'alexandria_prod_db';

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
END;
$guard$;

ALTER TABLE alexandria_prod_db.theses
  ADD COLUMN completed_on date,
  ADD COLUMN conference_presented_on date,
  ADD COLUMN public_released_at timestamptz,
  ADD COLUMN public_released_by uuid;

-- A recorded release requires staff approval and evidence for the study type.
-- The application validates the evidence and availability of the primary PDF.
ALTER TABLE alexandria_prod_db.theses
  ADD CONSTRAINT theses_public_release_check CHECK (
    (public_released_at IS NULL AND public_released_by IS NULL)
    OR (
      public_released_at IS NOT NULL
      AND public_released_by IS NOT NULL
      AND review_status = 'accepted'
      AND project_progress IS NOT DISTINCT FROM 'completed'
      AND (
        completed_on IS NULL
        OR completed_on <= (public_released_at AT TIME ZONE 'Asia/Manila')::date
      )
      AND (
        study_type = 'capstone'
        OR (
          study_type = 'thesis'
          AND (
            conference_presented_on IS NULL
            OR conference_presented_on <= (public_released_at AT TIME ZONE 'Asia/Manila')::date
          )
          AND NULLIF(btrim(conference), '') IS NOT NULL
        )
      )
    )
  );

ALTER TABLE alexandria_prod_db.thesis_review_comments
  DROP CONSTRAINT thesis_review_comments_field_key_check,
  ADD CONSTRAINT thesis_review_comments_field_key_check CHECK (field_key IN (
    'title',
    'authors',
    'advisers',
    'department',
    'study_type',
    'project_progress',
    'proposal_approved_on',
    'completed_on',
    'conference_presented_on',
    'publication_date',
    'publication_link',
    'conference',
    'research_area',
    'tags',
    'abstract',
    'recommendations',
    'lessons_learned',
    'pdf_general',
    'deployment_link',
    'teaser_thumbnail'
  ));

ALTER TABLE alexandria_prod_db.thesis_audits
  DROP CONSTRAINT thesis_audits_event_check,
  ADD CONSTRAINT thesis_audits_event_check CHECK (event IN (
    'submitted',
    'comment_added',
    'comment_addressed',
    'status_changed',
    'metadata_edited',
    'pdf_replaced',
    'resubmitted',
    'public_released',
    'public_withdrawn'
  ));

-- Extend only the existing prod writer's column-level UPDATE grant.
DO $grant$
DECLARE
  write_login constant text := 'REPLACE_WITH_APPROVED_PROD_WRITE_LOGIN';
BEGIN
  EXECUTE format(
    'GRANT UPDATE (completed_on, conference_presented_on, public_released_at, public_released_by) ON TABLE alexandria_prod_db.theses TO %I',
    write_login
  );
END;
$grant$;

COMMIT;
