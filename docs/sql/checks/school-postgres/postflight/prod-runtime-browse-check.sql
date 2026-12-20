-- Read-only runtime verification. Run in psql connected AS the dedicated prod browse login
-- on the confirmed DCISM production database before launching the app.
SELECT
  current_database() AS current_database,
  session_user AS session_user,
  current_user AS current_user,
  session_user = current_user AS uses_login_role,
  current_user <> pg_catalog.pg_get_userbyid(n.nspowner) AS runs_as_non_owner,
  -- Expect 0 across all 4 readable browse tables on a clean-slate launch.
  (SELECT count(*) FROM alexandria_prod_db.theses) AS theses_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_authors) AS thesis_authors_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_tags) AS thesis_tags_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_files) AS thesis_files_rows,
  -- Must all be false.
  (
    has_table_privilege('alexandria_prod_db.thesis_review_comments', 'SELECT')
    OR has_any_column_privilege('alexandria_prod_db.thesis_review_comments', 'SELECT')
  ) AS can_read_comments,
  (
    has_table_privilege('alexandria_prod_db.thesis_audits', 'SELECT')
    OR has_any_column_privilege('alexandria_prod_db.thesis_audits', 'SELECT')
  ) AS can_read_audits,
  has_schema_privilege('alexandria_prod_db', 'CREATE') AS can_create_in_schema,
  (
    has_table_privilege('alexandria_prod_db.theses', 'INSERT, UPDATE, DELETE, TRUNCATE')
    OR has_any_column_privilege('alexandria_prod_db.theses', 'INSERT, UPDATE')
  ) AS can_write_theses
FROM pg_catalog.pg_namespace AS n
WHERE n.nspname = 'alexandria_prod_db';
