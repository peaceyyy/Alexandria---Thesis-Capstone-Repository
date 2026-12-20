-- Read-only preflight. Run AFTER create-prod-schema.sql and BEFORE grant-prod-browse-login.sql
-- and grant-prod-write-login.sql, connected as the alexandria_prod_db schema owner.
-- Note: comma-separated privileges in has_*_privilege() use OR semantics in PostgreSQL,
-- so every required WITH GRANT OPTION privilege is checked individually with AND.
SELECT
  current_database() AS current_database,
  current_user AS active_user,
  r.oid = n.nspowner AS owns_prod_schema,
  r.rolcreaterole OR r.rolsuper AS can_create_cluster_roles,
  has_schema_privilege(r.oid, n.oid, 'USAGE WITH GRANT OPTION')
    AS can_grant_schema_usage,
  (
    has_table_privilege(r.oid, 'alexandria_prod_db.theses', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_authors', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_tags', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_files', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_audits', 'SELECT WITH GRANT OPTION')
  ) AS can_grant_all_table_select,
  (
    has_table_privilege(r.oid, 'alexandria_prod_db.theses', 'INSERT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_authors', 'INSERT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_tags', 'INSERT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_files', 'INSERT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments', 'INSERT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_audits', 'INSERT WITH GRANT OPTION')
  ) AS can_grant_all_table_insert,
  (
    has_table_privilege(r.oid, 'alexandria_prod_db.thesis_authors', 'DELETE WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_tags', 'DELETE WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments', 'DELETE WITH GRANT OPTION')
  ) AS can_grant_required_table_delete,
  (
    has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'title', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'abstract', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'department', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'year', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'research_area', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'study_type', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'review_status', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'project_progress', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'proposal_approved_on', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'publication_date', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'publication_link', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'deployment_link', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'conference', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'recommendations', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'lessons_learned', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.theses', 'updated_at', 'UPDATE WITH GRANT OPTION')
  ) AS can_grant_theses_16_col_update,
  has_column_privilege(r.oid, 'alexandria_prod_db.thesis_files', 'is_primary', 'UPDATE WITH GRANT OPTION')
    AS can_grant_files_is_primary_update,
  (
    has_column_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments', 'addressed_at', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments', 'addressed_by_user_id', 'UPDATE WITH GRANT OPTION')
    AND has_column_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments', 'member_revised_at', 'UPDATE WITH GRANT OPTION')
  ) AS can_grant_comments_3_col_update,
  (
    has_sequence_privilege(r.oid, 'alexandria_prod_db.theses_id_seq', 'USAGE WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.theses_id_seq', 'SELECT WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_authors_id_seq', 'USAGE WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_authors_id_seq', 'SELECT WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_tags_id_seq', 'USAGE WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_tags_id_seq', 'SELECT WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_files_id_seq', 'USAGE WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_files_id_seq', 'SELECT WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments_id_seq', 'USAGE WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_review_comments_id_seq', 'SELECT WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_audits_id_seq', 'USAGE WITH GRANT OPTION')
    AND has_sequence_privilege(r.oid, 'alexandria_prod_db.thesis_audits_id_seq', 'SELECT WITH GRANT OPTION')
  ) AS can_grant_all_6_sequences
FROM pg_catalog.pg_roles AS r
CROSS JOIN pg_catalog.pg_namespace AS n
WHERE r.rolname = current_user
  AND n.nspname = 'alexandria_prod_db';
