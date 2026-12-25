# DCISM Record & PDF Migration Runbook

Operational guide for migrating thesis records and private PDF files between DCISM PostgreSQL environments—whether copying selected records from staging (`alexandria_scratch`) to production (`alexandria_prod_db`) or moving the full repository to a future DCISM department-managed database and storage volume.

> [!IMPORTANT]
> **Safety rules for every migration:**
> - **Use the schema owner, not app logins.** The least-privilege `browse` and `write` logins cannot perform full data migrations or sequence resets.
> - **Keep environments isolated.** Never symlink staging and production PDF directories together, and never move (delete) files out of the source folder during migration—always copy and verify first.
> - **Skip staging-only tables.** `alexandria_scratch.profile_links` does not exist in `alexandria_prod_db` and must not be migrated.
> - **Keep secrets out of git.** Replace `<SOURCE_DB>`, `<TARGET_DB>`, `<SOURCE_OWNER>`, `<TARGET_OWNER>`, and passwords only in your local SSH/`psql` session.

## Scope & table order

Both `alexandria_scratch` (after [add-scratch-public-release.sql](../sql/school-postgres/add-scratch-public-release.sql)) and `alexandria_prod_db` (created by [create-prod-schema.sql](../sql/school-postgres/create-prod-schema.sql)) share the same 6 core tables. Always export and import them in **parent-first order**:

| Order | Table | Notes |
| --- | --- | --- |
| 1 | `theses` | Parent record; includes `theses_public_release_check` and `(submitted_by_user_id, request_id)` uniqueness |
| 2 | `thesis_authors` | References `theses(id)` |
| 3 | `thesis_tags` | References `theses(id)` (`ON DELETE CASCADE` on prod) |
| 4 | `thesis_files` | Metadata + flat `<uuid>.pdf` `storage_key` (unique) + `byte_size` + `checksum_sha256` |
| 5 | `thesis_review_comments` | References `theses(id)` |
| 6 | `thesis_audits` | Append-only event history referencing `theses(id)` |

### Identity & auth assumptions

- **Shared Supabase Auth (`fwqeevjyglgynaccdiyz`):** As long as source and target use the same Supabase Auth project, user UUID columns (`submitted_by_user_id`, `user_id`, `created_by_user_id`, `addressed_by_user_id`, `changed_by_user_id`, `public_released_by`) carry over unchanged. If authentication ever moves off that project, remap user UUIDs before importing.
- **Identity columns (`GENERATED ALWAYS AS IDENTITY`):** PostgreSQL `COPY`/`\copy` accepts explicit IDs directly. After importing explicit IDs, advance every table's `*_id_seq` sequence with `setval(...)` so new app submissions never collide with imported IDs.
- **Empty target vs non-empty target:**
  - **Empty target (simplest):** Keep original IDs and run `setval(...)` after import. Unused IDs below `max(id)` are simply skipped by future inserts.
  - **Non-empty target (has existing rows):** Do **not** force source IDs (they will collide). Insert `theses` without `id`, capture an `old_thesis_id -> new_thesis_id` map, and rewrite `thesis_id` on the 5 child tables before importing.

## Step 1: Verify PDF storage directories (SSH)

Confirm both environments point to separate, real directories (`chmod 0700`, not symlinks) outside the public web root:

```bash
grep '^DCISM_THESIS_PDF_DIR=' \
  ~/alexandria-staging.dcism.org/alexandria-staging/Alexandria/.env.local \
  ~/alexandria.dcism.org/alexandria-prod/Alexandria/.env.local

ls -ld \
  /data/users/s24103175/alexandria-data/staging/thesis-pdfs \
  /data/users/s24103175/alexandria-data/prod/thesis-pdfs
```

*(For a future department-storage migration, verify the new target `DCISM_THESIS_PDF_DIR` path the same way before copying files.)*

## Step 2: Read-only preflight checks

### Inspect the source database

Run as `<SOURCE_OWNER>` on `<SOURCE_DB>`. For a single-record transfer, filter by `<SRC_THESIS_ID>` (remove the `WHERE` clauses for a full migration, or exclude synthetic QA fixtures such as the rows listed in [scratch-thesis-files-manifest.md](../sql/school-postgres/scratch-thesis-files-manifest.md)):

```sql
SELECT id, title, study_type, review_status, project_progress, public_released_at
FROM <SOURCE_SCHEMA>.theses
WHERE id = <SRC_THESIS_ID>;

SELECT 'thesis_authors' AS tbl, count(*) FROM <SOURCE_SCHEMA>.thesis_authors WHERE thesis_id = <SRC_THESIS_ID>
UNION ALL SELECT 'thesis_tags', count(*) FROM <SOURCE_SCHEMA>.thesis_tags WHERE thesis_id = <SRC_THESIS_ID>
UNION ALL SELECT 'thesis_files', count(*) FROM <SOURCE_SCHEMA>.thesis_files WHERE thesis_id = <SRC_THESIS_ID>
UNION ALL SELECT 'thesis_review_comments', count(*) FROM <SOURCE_SCHEMA>.thesis_review_comments WHERE thesis_id = <SRC_THESIS_ID>
UNION ALL SELECT 'thesis_audits', count(*) FROM <SOURCE_SCHEMA>.thesis_audits WHERE thesis_id = <SRC_THESIS_ID>;

SELECT id, thesis_id, storage_key, content_type, byte_size, checksum_sha256, is_primary
FROM <SOURCE_SCHEMA>.thesis_files
WHERE thesis_id = <SRC_THESIS_ID>
ORDER BY id;
```

### Inspect the target database

Run as `<TARGET_OWNER>` on `<TARGET_DB>` to confirm current counts (expect all `0` for an empty target):

```sql
SELECT 'theses' AS tbl, count(*) FROM <TARGET_SCHEMA>.theses
UNION ALL SELECT 'thesis_authors', count(*) FROM <TARGET_SCHEMA>.thesis_authors
UNION ALL SELECT 'thesis_tags', count(*) FROM <TARGET_SCHEMA>.thesis_tags
UNION ALL SELECT 'thesis_files', count(*) FROM <TARGET_SCHEMA>.thesis_files
UNION ALL SELECT 'thesis_review_comments', count(*) FROM <TARGET_SCHEMA>.thesis_review_comments
UNION ALL SELECT 'thesis_audits', count(*) FROM <TARGET_SCHEMA>.thesis_audits;
```

## Step 3A: Selective or single-record migration (`psql \copy`)

Use this path when copying one or a few specific records into an **empty** target schema (keeping original IDs). Always use an explicit absolute temporary path (not `~`) inside `psql` heredocs.

### 1. Export from source

```bash
TMP_DIR="/data/users/$USER/tmp-migration"
mkdir -p "$TMP_DIR" && chmod 0700 "$TMP_DIR"

# Replace <SOURCE_OWNER>, <SOURCE_DB>, <SOURCE_SCHEMA>, <SRC_THESIS_ID>, and <TMP_DIR>
psql -U <SOURCE_OWNER> -d <SOURCE_DB> -v ON_ERROR_STOP=1 <<'SQL'
\copy (SELECT id, title, abstract, department, year, research_area, study_type, review_status, project_progress, proposal_approved_on, completed_on, conference_presented_on, publication_date, publication_link, conference, submitted_by_user_id, deployment_link, recommendations, lessons_learned, request_id, public_released_at, public_released_by, created_at, updated_at FROM <SOURCE_SCHEMA>.theses WHERE id = <SRC_THESIS_ID>) TO '<TMP_DIR>/theses.csv' WITH CSV HEADER
\copy (SELECT id, thesis_id, user_id, display_name, contribution_role, sort_order FROM <SOURCE_SCHEMA>.thesis_authors WHERE thesis_id = <SRC_THESIS_ID>) TO '<TMP_DIR>/thesis_authors.csv' WITH CSV HEADER
\copy (SELECT id, thesis_id, tag FROM <SOURCE_SCHEMA>.thesis_tags WHERE thesis_id = <SRC_THESIS_ID>) TO '<TMP_DIR>/thesis_tags.csv' WITH CSV HEADER
\copy (SELECT id, thesis_id, storage_key, content_type, byte_size, checksum_sha256, is_primary, created_at FROM <SOURCE_SCHEMA>.thesis_files WHERE thesis_id = <SRC_THESIS_ID>) TO '<TMP_DIR>/thesis_files.csv' WITH CSV HEADER
\copy (SELECT id, thesis_id, field_key, comment, created_by_user_id, addressed_at, addressed_by_user_id, member_revised_at, created_at FROM <SOURCE_SCHEMA>.thesis_review_comments WHERE thesis_id = <SRC_THESIS_ID>) TO '<TMP_DIR>/thesis_review_comments.csv' WITH CSV HEADER
\copy (SELECT id, thesis_id, changed_by_user_id, event, change_description, change_details, updated_at FROM <SOURCE_SCHEMA>.thesis_audits WHERE thesis_id = <SRC_THESIS_ID>) TO '<TMP_DIR>/thesis_audits.csv' WITH CSV HEADER
SQL
```

*(For multiple selected records, replace `= <SRC_THESIS_ID>` with `IN (<ID_1>, <ID_2>, ...)`.)*

### 2. Import into target inside one transaction

Add `-h 127.0.0.1` if your DCISM PostgreSQL login expects TCP instead of a local Unix socket.

```bash
# Replace <TARGET_OWNER>, <TARGET_DB>, <TARGET_SCHEMA>, and <TMP_DIR>
psql -U <TARGET_OWNER> -d <TARGET_DB> -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;

\copy <TARGET_SCHEMA>.theses (id, title, abstract, department, year, research_area, study_type, review_status, project_progress, proposal_approved_on, completed_on, conference_presented_on, publication_date, publication_link, conference, submitted_by_user_id, deployment_link, recommendations, lessons_learned, request_id, public_released_at, public_released_by, created_at, updated_at) FROM '<TMP_DIR>/theses.csv' WITH CSV HEADER
\copy <TARGET_SCHEMA>.thesis_authors (id, thesis_id, user_id, display_name, contribution_role, sort_order) FROM '<TMP_DIR>/thesis_authors.csv' WITH CSV HEADER
\copy <TARGET_SCHEMA>.thesis_tags (id, thesis_id, tag) FROM '<TMP_DIR>/thesis_tags.csv' WITH CSV HEADER
\copy <TARGET_SCHEMA>.thesis_files (id, thesis_id, storage_key, content_type, byte_size, checksum_sha256, is_primary, created_at) FROM '<TMP_DIR>/thesis_files.csv' WITH CSV HEADER
\copy <TARGET_SCHEMA>.thesis_review_comments (id, thesis_id, field_key, comment, created_by_user_id, addressed_at, addressed_by_user_id, member_revised_at, created_at) FROM '<TMP_DIR>/thesis_review_comments.csv' WITH CSV HEADER
\copy <TARGET_SCHEMA>.thesis_audits (id, thesis_id, changed_by_user_id, event, change_description, change_details, updated_at) FROM '<TMP_DIR>/thesis_audits.csv' WITH CSV HEADER

SELECT setval(
  pg_get_serial_sequence('<TARGET_SCHEMA>.theses', 'id'),
  COALESCE((SELECT max(id) FROM <TARGET_SCHEMA>.theses), 1),
  EXISTS (SELECT 1 FROM <TARGET_SCHEMA>.theses)
);
SELECT setval(
  pg_get_serial_sequence('<TARGET_SCHEMA>.thesis_authors', 'id'),
  COALESCE((SELECT max(id) FROM <TARGET_SCHEMA>.thesis_authors), 1),
  EXISTS (SELECT 1 FROM <TARGET_SCHEMA>.thesis_authors)
);
SELECT setval(
  pg_get_serial_sequence('<TARGET_SCHEMA>.thesis_tags', 'id'),
  COALESCE((SELECT max(id) FROM <TARGET_SCHEMA>.thesis_tags), 1),
  EXISTS (SELECT 1 FROM <TARGET_SCHEMA>.thesis_tags)
);
SELECT setval(
  pg_get_serial_sequence('<TARGET_SCHEMA>.thesis_files', 'id'),
  COALESCE((SELECT max(id) FROM <TARGET_SCHEMA>.thesis_files), 1),
  EXISTS (SELECT 1 FROM <TARGET_SCHEMA>.thesis_files)
);
SELECT setval(
  pg_get_serial_sequence('<TARGET_SCHEMA>.thesis_review_comments', 'id'),
  COALESCE((SELECT max(id) FROM <TARGET_SCHEMA>.thesis_review_comments), 1),
  EXISTS (SELECT 1 FROM <TARGET_SCHEMA>.thesis_review_comments)
);
SELECT setval(
  pg_get_serial_sequence('<TARGET_SCHEMA>.thesis_audits', 'id'),
  COALESCE((SELECT max(id) FROM <TARGET_SCHEMA>.thesis_audits), 1),
  EXISTS (SELECT 1 FROM <TARGET_SCHEMA>.thesis_audits)
);

COMMIT;
SQL
```

### 3. Copy each referenced PDF and verify its checksum

```bash
SOURCE_PDF="<SOURCE_PDF_DIR>/<storage_key>"
TARGET_PDF="<TARGET_PDF_DIR>/<storage_key>"

cp -p "$SOURCE_PDF" "$TARGET_PDF"
chmod 0600 "$TARGET_PDF"
ls -l "$TARGET_PDF"
stat -c '%s' "$TARGET_PDF"
sha256sum "$TARGET_PDF"
```

Confirm the byte size and SHA-256 hash match `thesis_files.byte_size` and `thesis_files.checksum_sha256` from Step 2.

## Step 3B: Full database & storage cutover (future DCISM department migration)

Use this path when migrating the entire production database and PDF volume to department-managed infrastructure:

1. **Freeze writes on the source app** so no new submissions or edits land mid-copy:
   - Set `DCISM_POSTGRES_UPLOAD_ENABLED=false` in the source `.env.local` and restart only that environment's worker PIDs (see [dcism-production-cutover-runbook.md](dcism-production-cutover-runbook.md) or [dcism-staging-deployment-runbook.md](dcism-staging-deployment-runbook.md)).
2. **Prepare the empty target schema and least-privilege roles** following [dcism-production-cutover-runbook.md](dcism-production-cutover-runbook.md) (Steps 1–11 of the database setup sequence).
3. **Export and import all 6 tables** using the same `\copy` + `BEGIN; ... COMMIT;` + `setval(...)` flow from Step 3A (removing the `WHERE` filter so all production rows transfer, or filtering out QA rows if migrating from staging).
4. **Export a file manifest and sync PDFs:**
   ```bash
   psql -U <SOURCE_OWNER> -d <SOURCE_DB> -At -F $'\t' -c \
     "SELECT storage_key, byte_size, checksum_sha256 FROM <SOURCE_SCHEMA>.thesis_files ORDER BY id;" \
     > "<TMP_DIR>/pdf-manifest.tsv"

   rsync -av --chmod=F600 --exclude='.tmp-*' --no-links \
     "<SOURCE_PDF_DIR>/" "<TARGET_PDF_DIR>/"
   ```
5. **Verify every PDF in the manifest** on the target filesystem before cutting over traffic:
   ```bash
   while IFS=$'\t' read -r key expected_size expected_sha; do
     target="<TARGET_PDF_DIR>/$key"
     actual_size=$(stat -c '%s' "$target")
     actual_sha=$(sha256sum "$target" | awk '{print $1}')
     if [ "$actual_size" != "$expected_size" ] || [ "$actual_sha" != "$expected_sha" ]; then
       echo "MISMATCH: $key (size $actual_size vs $expected_size, sha $actual_sha vs $expected_sha)"
       exit 1
     fi
   done < "<TMP_DIR>/pdf-manifest.tsv"
   echo "All manifest PDFs verified."
   ```
6. **Switch `.env.local`** on the new host (`DCISM_POSTGRES_*` and `DCISM_THESIS_PDF_DIR`), run `bun run build` if any `NEXT_PUBLIC_*` changed, restart the target worker, and run the live verification checks before re-enabling uploads.

## Step 4: Postflight verification & cleanup

1. **Compare row counts:** Re-run the target row-count query from Step 2 and confirm every table matches the expected counts from the source preflight.
2. **Confirm sequences are ahead of `max(id)`:**
   ```sql
   SELECT
     tbl,
     last_value,
     is_called
   FROM (
     SELECT 'theses' AS tbl, last_value, is_called FROM <TARGET_SCHEMA>.theses_id_seq
     UNION ALL SELECT 'thesis_authors', last_value, is_called FROM <TARGET_SCHEMA>.thesis_authors_id_seq
     UNION ALL SELECT 'thesis_tags', last_value, is_called FROM <TARGET_SCHEMA>.thesis_tags_id_seq
     UNION ALL SELECT 'thesis_files', last_value, is_called FROM <TARGET_SCHEMA>.thesis_files_id_seq
     UNION ALL SELECT 'thesis_review_comments', last_value, is_called FROM <TARGET_SCHEMA>.thesis_review_comments_id_seq
     UNION ALL SELECT 'thesis_audits', last_value, is_called FROM <TARGET_SCHEMA>.thesis_audits_id_seq
   ) s;
   ```
3. **Run schema & grant postflight checks** (for full cutovers):
   - [prod-role-grants-postflight.sql](../sql/checks/school-postgres/postflight/prod-role-grants-postflight.sql)
   - [prod-public-release-postflight.sql](../sql/checks/school-postgres/postflight/prod-public-release-postflight.sql)
4. **Test the live app:**
   - Signed out: confirm records with `public_released_at IS NULL` stay hidden and their `/api/school/theses/<id>/file` endpoint returns `404`.
   - Signed in as an approved account: confirm the thesis detail page, authors, tags, and PDF stream all load cleanly.
5. **Delete the temporary export folder:**
   ```bash
   rm -rf "<TMP_DIR>"
   ```

## Rollback

- **Error during SQL import:** Because the import runs inside `BEGIN; ... COMMIT;` with `-v ON_ERROR_STOP=1`, any error rolls back the entire transaction automatically.
- **Undo a single migrated record after commit:** As `<TARGET_OWNER>` inside a transaction, inspect and delete the target row (`DELETE FROM <TARGET_SCHEMA>.theses WHERE id = <MIGRATED_ID>;` — `ON DELETE CASCADE` clears all 5 child tables in `alexandria_prod_db`), then remove only the copied `<storage_key>` PDF from `<TARGET_PDF_DIR>`. Never delete source rows or source PDFs during rollback.
- **Abort a full cutover:** Keep the source database and PDF directory untouched until the new target has passed live verification; if needed, re-enable `DCISM_POSTGRES_UPLOAD_ENABLED=true` on the source environment and point traffic back.
