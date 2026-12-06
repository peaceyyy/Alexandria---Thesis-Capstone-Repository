-- Run separately after applying the reviewed scratch schema.
SELECT
  (SELECT count(*) FROM alexandria_scratch.theses) AS thesis_rows,
  (SELECT count(*) FROM alexandria_scratch.thesis_authors) AS author_rows,
  (SELECT count(*) FROM alexandria_scratch.thesis_tags) AS tag_rows,
  (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS c
    WHERE c.contype = 'f'
      AND c.convalidated
      AND c.confrelid = 'alexandria_scratch.theses'::regclass
      AND c.conrelid IN (
        'alexandria_scratch.thesis_authors'::regclass,
        'alexandria_scratch.thesis_tags'::regclass
      )
  ) AS validated_thesis_foreign_keys,
  (
    SELECT count(*)
    FROM pg_catalog.pg_namespace AS n
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))
    ) AS grant_entry
    WHERE n.nspname = 'alexandria_scratch'
      AND grant_entry.grantee = 0
  ) AS public_schema_grants;
