-- OWNER-ONLY post-smoke-test cleanup for alexandria_prod_db.
-- Run ONLY ONCE after the single live smoke-test upload and BEFORE opening submissions.
-- Preconditions:
--   1. Connected as the alexandria_prod_db schema owner (never run as browse or write login).
--   2. Exactly 1 thesis row exists in alexandria_prod_db.theses (the smoke-test submission).
--   3. Replace -1 with the exact smoke-test thesis ID below.
-- After committing:
--   1. Delete the matching <uuid>.pdf file(s) logged in NOTICE output from:
--      /data/users/s24103175/alexandria-data/prod/thesis-pdfs
--   2. Re-run docs/sql/checks/school-postgres/postflight/prod-schema-postflight.sql
--      and confirm 0 rows across all 6 tables.
BEGIN;

DO $cleanup$
DECLARE
  smoke_test_thesis_id constant bigint := -1; -- REPLACE with the exact smoke-test thesis id
  schema_owner oid;
  total_theses bigint;
  target_count bigint;
  file_keys text[];
  remaining_children bigint;
BEGIN
  IF smoke_test_thesis_id <= 0 THEN
    RAISE EXCEPTION 'Set smoke_test_thesis_id to the exact smoke-test thesis id before running cleanup';
  END IF;

  SELECT nspowner INTO STRICT schema_owner
  FROM pg_catalog.pg_namespace
  WHERE nspname = 'alexandria_prod_db';

  IF (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user) <> schema_owner THEN
    RAISE EXCEPTION 'Run smoke-test cleanup as the alexandria_prod_db schema owner only';
  END IF;

  SELECT count(*) INTO total_theses FROM alexandria_prod_db.theses;
  IF total_theses <> 1 THEN
    RAISE EXCEPTION 'Refusing to run cleanup: expected 1 total thesis row, found %', total_theses;
  END IF;

  SELECT count(*) INTO target_count
  FROM alexandria_prod_db.theses
  WHERE id = smoke_test_thesis_id;

  IF target_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 row matching id = %, found %', smoke_test_thesis_id, target_count;
  END IF;

  SELECT coalesce(array_agg(storage_key ORDER BY id), ARRAY[]::text[])
  INTO file_keys
  FROM alexandria_prod_db.thesis_files
  WHERE thesis_id = smoke_test_thesis_id;

  RAISE NOTICE 'Before delete (thesis id=%): authors=%, tags=%, files=%, comments=%, audits=%, pdf_files=%',
    smoke_test_thesis_id,
    (SELECT count(*) FROM alexandria_prod_db.thesis_authors WHERE thesis_id = smoke_test_thesis_id),
    (SELECT count(*) FROM alexandria_prod_db.thesis_tags WHERE thesis_id = smoke_test_thesis_id),
    (SELECT count(*) FROM alexandria_prod_db.thesis_files WHERE thesis_id = smoke_test_thesis_id),
    (SELECT count(*) FROM alexandria_prod_db.thesis_review_comments WHERE thesis_id = smoke_test_thesis_id),
    (SELECT count(*) FROM alexandria_prod_db.thesis_audits WHERE thesis_id = smoke_test_thesis_id),
    file_keys;

  -- ON DELETE CASCADE removes matching rows from all 5 child tables.
  DELETE FROM alexandria_prod_db.theses
  WHERE id = smoke_test_thesis_id;

  SELECT
    (SELECT count(*) FROM alexandria_prod_db.thesis_authors WHERE thesis_id = smoke_test_thesis_id)
    + (SELECT count(*) FROM alexandria_prod_db.thesis_tags WHERE thesis_id = smoke_test_thesis_id)
    + (SELECT count(*) FROM alexandria_prod_db.thesis_files WHERE thesis_id = smoke_test_thesis_id)
    + (SELECT count(*) FROM alexandria_prod_db.thesis_review_comments WHERE thesis_id = smoke_test_thesis_id)
    + (SELECT count(*) FROM alexandria_prod_db.thesis_audits WHERE thesis_id = smoke_test_thesis_id)
  INTO remaining_children;

  IF remaining_children <> 0 THEN
    RAISE EXCEPTION 'Expected 0 remaining child rows after CASCADE delete, found %', remaining_children;
  END IF;

  RAISE NOTICE 'After delete: remaining child rows for thesis id=% is 0. Remember to remove PDF file(s) % from /data/users/s24103175/alexandria-data/prod/thesis-pdfs.',
    smoke_test_thesis_id,
    file_keys;
END;
$cleanup$;

-- Optional clean-slate identity reset (pre-launch ONLY, never after opening submissions):
-- Uncomment ONLY if you want the first real submission to start at id = 1.
-- Verify all 6 tables already have 0 rows before running.
--
-- TRUNCATE TABLE
--   alexandria_prod_db.thesis_audits,
--   alexandria_prod_db.thesis_review_comments,
--   alexandria_prod_db.thesis_files,
--   alexandria_prod_db.thesis_tags,
--   alexandria_prod_db.thesis_authors,
--   alexandria_prod_db.theses
-- RESTART IDENTITY;

COMMIT;
