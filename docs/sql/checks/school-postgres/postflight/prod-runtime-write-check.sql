-- Read-only runtime verification. Run in psql connected AS the dedicated prod write login
-- on the confirmed DCISM production database before launching the app.
SELECT
  current_database() AS current_database,
  session_user AS session_user,
  current_user AS current_user,
  session_user = current_user AS uses_login_role,
  current_user <> pg_catalog.pg_get_userbyid(n.nspowner) AS runs_as_non_owner,
  -- Expect 0 across all 6 tables on a clean-slate launch.
  (SELECT count(*) FROM alexandria_prod_db.theses) AS theses_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_authors) AS thesis_authors_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_tags) AS thesis_tags_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_files) AS thesis_files_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_review_comments) AS thesis_review_comments_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_audits) AS thesis_audits_rows,
  -- Must all be false.
  has_schema_privilege('alexandria_prod_db', 'CREATE') AS can_create_in_schema,
  has_table_privilege('alexandria_prod_db.theses', 'DELETE') AS can_delete_theses,
  (
    has_table_privilege('alexandria_prod_db.thesis_audits', 'UPDATE')
    OR has_any_column_privilege('alexandria_prod_db.thesis_audits', 'UPDATE')
  ) AS can_update_audits,
  has_table_privilege('alexandria_prod_db.thesis_files', 'DELETE') AS can_delete_files
FROM pg_catalog.pg_namespace AS n
WHERE n.nspname = 'alexandria_prod_db';
