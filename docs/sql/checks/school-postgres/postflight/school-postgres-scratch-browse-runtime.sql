-- Run from the school staging runtime while connected as the dedicated browse login.
-- Use the confirmed scratch database. This reads counts and privileges only.
SELECT
  session_user = current_user AS uses_login_role,
  current_user <> pg_catalog.pg_get_userbyid(n.nspowner) AS runs_as_non_owner,
  (SELECT count(*) FROM alexandria_scratch.theses) AS thesis_rows,
  (SELECT count(*) FROM alexandria_scratch.thesis_authors) AS author_rows,
  (SELECT count(*) FROM alexandria_scratch.thesis_tags) AS tag_rows,
  has_any_column_privilege('alexandria_scratch.profile_links', 'SELECT')
    AS can_read_profile_links
FROM pg_catalog.pg_namespace AS n
WHERE n.nspname = 'alexandria_scratch';
