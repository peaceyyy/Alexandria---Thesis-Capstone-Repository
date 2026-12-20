-- Read-only postflight. Run after create-prod-schema.sql (and again after smoke-test cleanup)
-- on the confirmed DCISM production database.
WITH expected_fk_tables(table_name, rel_oid) AS (
  VALUES
    ('thesis_authors',         'alexandria_prod_db.thesis_authors'::regclass),
    ('thesis_tags',            'alexandria_prod_db.thesis_tags'::regclass),
    ('thesis_files',           'alexandria_prod_db.thesis_files'::regclass),
    ('thesis_review_comments', 'alexandria_prod_db.thesis_review_comments'::regclass),
    ('thesis_audits',          'alexandria_prod_db.thesis_audits'::regclass)
),
expected_indexes(index_name) AS (
  VALUES
    ('theses_browse_order_idx'),
    ('thesis_authors_thesis_order_idx'),
    ('thesis_tags_thesis_tag_idx'),
    ('thesis_files_one_primary_idx'),
    ('theses_submitter_request_id_idx'),
    ('theses_submitter_created_idx'),
    ('thesis_review_comments_thesis_created_idx'),
    ('thesis_audits_thesis_updated_idx'),
    ('thesis_audits_updated_id_idx'),
    ('theses_status_created_idx')
),
actual_non_constraint_indexes AS (
  SELECT c.relname::text AS index_name
  FROM pg_catalog.pg_index AS i
  JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
  JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'alexandria_prod_db'
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint AS con
      WHERE con.conindid = i.indexrelid
    )
)
SELECT
  current_database() AS current_database,
  current_user AS active_user,
  -- Confirm all 6 tables exist and hold 0 rows on a clean-slate launch.
  (SELECT count(*) FROM alexandria_prod_db.theses) AS theses_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_authors) AS thesis_authors_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_tags) AS thesis_tags_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_files) AS thesis_files_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_review_comments) AS thesis_review_comments_rows,
  (SELECT count(*) FROM alexandria_prod_db.thesis_audits) AS thesis_audits_rows,
  -- Shared Supabase (Option B) owns public.users; profile_links must not exist here.
  to_regclass('alexandria_prod_db.profile_links') IS NULL AS profile_links_absent,
  -- All 5 child tables must have validated ON DELETE CASCADE FKs to theses(id).
  (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS c
    JOIN expected_fk_tables AS efk ON efk.rel_oid = c.conrelid
    WHERE c.contype = 'f'
      AND c.convalidated
      AND c.confdeltype = 'c'
      AND c.confrelid = 'alexandria_prod_db.theses'::regclass
  ) AS validated_cascading_fks,
  ARRAY(
    SELECT efk.table_name
    FROM expected_fk_tables AS efk
    WHERE NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint AS c
      WHERE c.conrelid = efk.rel_oid
        AND c.contype = 'f'
        AND c.convalidated
        AND c.confdeltype = 'c'
        AND c.confrelid = 'alexandria_prod_db.theses'::regclass
    )
    ORDER BY efk.table_name
  ) AS missing_or_non_cascading_fk_tables,
  -- Expect 10 matched standalone indexes and empty missing/unexpected arrays.
  (
    SELECT count(*)
    FROM expected_indexes AS ei
    JOIN actual_non_constraint_indexes AS ai ON ai.index_name = ei.index_name
  ) AS matched_expected_indexes,
  ARRAY(
    SELECT ei.index_name
    FROM expected_indexes AS ei
    WHERE NOT EXISTS (
      SELECT 1
      FROM actual_non_constraint_indexes AS ai
      WHERE ai.index_name = ei.index_name
    )
    ORDER BY ei.index_name
  ) AS missing_expected_indexes,
  ARRAY(
    SELECT ai.index_name
    FROM actual_non_constraint_indexes AS ai
    ORDER BY ai.index_name
  ) AS actual_non_constraint_index_names,
  -- PUBLIC (grantee = 0) must hold zero grants on schema, tables, and sequences.
  (
    SELECT count(*)
    FROM pg_catalog.pg_namespace AS n
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))
    ) AS grant_entry
    WHERE n.nspname = 'alexandria_prod_db'
      AND grant_entry.grantee = 0
  ) AS public_schema_grants,
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
    ) AS grant_entry
    WHERE n.nspname = 'alexandria_prod_db'
      AND c.relkind IN ('r', 'p')
      AND grant_entry.grantee = 0
  ) AS public_table_grants,
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      coalesce(c.relacl, pg_catalog.acldefault('s', c.relowner))
    ) AS grant_entry
    WHERE n.nspname = 'alexandria_prod_db'
      AND c.relkind = 'S'
      AND grant_entry.grantee = 0
  ) AS public_sequence_grants;
