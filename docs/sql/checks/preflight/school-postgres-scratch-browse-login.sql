-- Run in Adminer on the confirmed DCISM scratch database.
SELECT
  r.oid = n.nspowner AS owns_scratch_schema,
  r.rolcreaterole OR r.rolsuper AS can_create_cluster_roles,
  has_schema_privilege(r.oid, n.oid, 'USAGE WITH GRANT OPTION')
    AS can_grant_schema_usage,
  has_table_privilege(r.oid, 'alexandria_scratch.theses', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_scratch.thesis_authors', 'SELECT WITH GRANT OPTION')
    AND has_table_privilege(r.oid, 'alexandria_scratch.thesis_tags', 'SELECT WITH GRANT OPTION')
    AS can_grant_browse_select
FROM pg_catalog.pg_roles AS r
CROSS JOIN pg_catalog.pg_namespace AS n
WHERE r.rolname = current_user
  AND n.nspname = 'alexandria_scratch';
