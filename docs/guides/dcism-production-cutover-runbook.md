# Alexandria DCISM production cutover

Prepared 2026-12-21. **Supersedes the 2026-12-05 runbook**, which kept `DCISM_POSTGRES_BROWSE_ENABLED=false` and left repository data on Supabase. Production now targets isolated DCISM PostgreSQL (`alexandria_prod_db`) and local private PDF storage on `https://alexandria.dcism.org`, while sharing the existing Supabase project (`fwqeevjyglgynaccdiyz`, Option B) for Auth and `public.users`.

> [!IMPORTANT]
> **Explicitly out of scope for this cutover:**
> - **Backups:** Deferred until after production hosting is live (track in a follow-up before broad student submissions).
> - **Email / SMTP / DNS:** Handled in a separate conversation; do not block production DB or code isolation on SMTP.
> - **Data migration:** Clean-slate launch — `0` thesis rows migrated. Run `1` live smoke-test upload after cutover and delete it before opening submissions.
> - **Secrets:** Never commit real passwords, Supabase keys, session cookies, Auth links, or signed URLs in this repo or in SQL files.

## Locked-in production architecture

| Item | Production value |
| --- | --- |
| Official domain | `https://alexandria.dcism.org` (`alexandria.dcism.org`) |
| SSH / SFTP host | `ver.dcism.org` (port `22072`, user `s24103175`) |
| Custom App loopback port | `127.0.0.1:20365` (separate from staging on `20348`) |
| Repo / app directory | `~/alexandria.dcism.org/alexandria-prod` (`.../Alexandria`) |
| Private PDF root | `/data/users/s24103175/alexandria-data/prod/thesis-pdfs` (`chmod 0700`, real directory outside Apache web root; do not symlink to staging) |
| Runtime env file | `~/alexandria.dcism.org/alexandria-prod/Alexandria/.env.local` (`chmod 0600`) |
| PostgreSQL slot posture | **Option A:** 3 new DCISM panel slots — dedicated prod DB/owner + dedicated prod `browse` login + dedicated prod `write` login |
| PostgreSQL schema | `alexandria_prod_db` (6 tables: `theses`, `thesis_authors`, `thesis_tags` with `ON DELETE CASCADE`, `thesis_files`, `thesis_review_comments`, `thesis_audits`; **no** `profile_links`) |
| Auth & user profiles | Shared Supabase project `fwqeevjyglgynaccdiyz` (Option B — `auth` + `public.users`) |
| Bun runtime check | Use `/data/users/s24103175/.bun/bin/bun` (`1.4.5`, exact match for `Alexandria/package.json`); `/usr/local/bin/bun` is `1.4.2` |

## Staging-first verification pipeline

Keep `https://alexandria-staging.dcism.org` (port `20348`, schema `alexandria_scratch`, `/data/users/s24103175/alexandria-data/staging/thesis-pdfs`) isolated from production at every step:

1. Deploy and verify the candidate commit on staging first (see [dcism-staging-deployment-runbook.md](dcism-staging-deployment-runbook.md)), including the new `DCISM_POSTGRES_ALLOWED_HOSTS`, `DCISM_POSTGRES_SCHEMA`, and `DCISM_POSTGRES_ALLOW_LOCALHOST` env keys.
2. Confirm staging still reads and writes only `alexandria_scratch` and rejects unexpected `Host` headers.
3. Verify the exact production release SHA, `bun --version` on host, and production Custom App HTTPS forwarding (`Host: alexandria.dcism.org` to `127.0.0.1:20365`) before executing the database setup.
4. Obtain explicit sign-off before opening production to users. Browser automation and E2E verification require separate approval.

## Production `.env.local` template (values stay on server only)

Create `~/alexandria.dcism.org/alexandria-prod/Alexandria/.env.local` with `chmod 0600`. Populate secrets directly on the server — never paste them into git or chat logs.

```env
# Shared Supabase Auth & public.users (Option B — project fwqeevjyglgynaccdiyz)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# DCISM PostgreSQL runtime guards
APP_ENV=production
DCISM_POSTGRES_ALLOWED_HOSTS=alexandria.dcism.org
DCISM_POSTGRES_SCHEMA=alexandria_prod_db
DCISM_POSTGRES_ALLOW_LOCALHOST=false

# Dedicated prod read-only browse login (Option A slot 2)
DCISM_POSTGRES_BROWSE_ENABLED=true
DCISM_POSTGRES_BROWSE_DATABASE=
DCISM_POSTGRES_BROWSE_USER=
DCISM_POSTGRES_BROWSE_PASSWORD=

# Dedicated prod least-privilege write login (Option A slot 3)
DCISM_POSTGRES_UPLOAD_ENABLED=true
DCISM_POSTGRES_WRITE_DATABASE=
DCISM_POSTGRES_WRITE_USER=
DCISM_POSTGRES_WRITE_PASSWORD=

# Isolated private PDF storage root (chmod 0700, outside public web root)
DCISM_THESIS_PDF_DIR=/data/users/s24103175/alexandria-data/prod/thesis-pdfs
```

> [!NOTE]
> `NEXT_PUBLIC_*` values are embedded during `bun run build`. Re-run `bun run build` whenever any `NEXT_PUBLIC_*` variable changes.

## Database setup sequence (Adminer / `psql`)

Provision all 3 Option A database slots in the DCISM control panel first, then run these reviewed scripts in exact order. Replace placeholder login names only in your local Adminer/`psql` session — keep the checked-in SQL files placeholder-only.

| Step | Script | Run as | What it verifies or applies |
| --- | --- | --- | --- |
| 1 | [prod-inventory.sql](../sql/checks/school-postgres/preflight/prod-inventory.sql) | Prod DB owner | Checks `current_database()`, `current_user`, `server_version`, schema creation rights, `public` objects, extensions, `alexandria_prod_db_exists = false`, and `alexandria_scratch_exists` (`false` confirms isolated DB). |
| 2 | [prod-login-candidates.sql](../sql/checks/school-postgres/preflight/prod-login-candidates.sql) | Prod DB owner | Verifies both prod login slots exist, can log in and connect, have no admin flags, are not members of DB/schema owners, are distinct (`browse <> write`), lack `CREATE` on `alexandria_prod_db`, and have no access to `alexandria_scratch` (safe if schema absent). |
| 3 | [create-prod-schema.sql](../sql/school-postgres/create-prod-schema.sql) | Prod DB owner | Creates `alexandria_prod_db` (plain `CREATE SCHEMA` fails if it already exists), revokes `PUBLIC` grants, creates all 6 tables (`thesis_tags.thesis_id` includes `ON DELETE CASCADE`; no `profile_links`), includes the 4 public-release columns and constraints, and adds all 10 standalone indexes. *(For an existing DB created from the earlier 16-column snapshot, run [add-prod-public-release.sql](../sql/school-postgres/add-prod-public-release.sql) instead, then verify with [prod-public-release-postflight.sql](../sql/checks/school-postgres/postflight/prod-public-release-postflight.sql).)* |
| 4 | [prod-owner-grant-check.sql](../sql/checks/school-postgres/preflight/prod-owner-grant-check.sql) | Prod DB owner | Confirms ownership, `USAGE WITH GRANT OPTION`, and all required table/column/sequence `WITH GRANT OPTION` privileges before granting. |
| 5 | [grant-prod-browse-login.sql](../sql/school-postgres/grant-prod-browse-login.sql) | Prod DB owner | Grants `USAGE` on `alexandria_prod_db` and `SELECT` on `theses`, `thesis_authors`, `thesis_tags`, and `thesis_files` only (no comments, audits, sequences, or writes). |
| 6 | [grant-prod-write-login.sql](../sql/school-postgres/grant-prod-write-login.sql) | Prod DB owner | Grants `USAGE`, table `SELECT`/`INSERT`, scoped column `UPDATE` (20 mutable `theses` columns, including `completed_on`, `conference_presented_on`, `public_released_at`, and `public_released_by`; `thesis_files.is_primary`; 3 `thesis_review_comments` columns), `DELETE` on `thesis_authors`/`thesis_tags`/`thesis_review_comments`, append-only `thesis_audits`, and `USAGE, SELECT` on all 6 `*_id_seq` sequences. |
| 7 | [prod-schema-postflight.sql](../sql/checks/school-postgres/postflight/prod-schema-postflight.sql) | Prod DB owner | Confirms `0` rows in all 6 tables, `profile_links_absent = true`, `validated_cascading_fks = 5`, `matched_expected_indexes = 10`, and `0` `PUBLIC` grants on schema, tables, and sequences. |
| 8 | [prod-role-grants-postflight.sql](../sql/checks/school-postgres/postflight/prod-role-grants-postflight.sql) | Prod DB owner | Verifies full browse/write privilege matrix, blocked immutable columns/deletes/truncates, `distinct_from_browse = true`, and no cross-schema `alexandria_scratch` access. |
| 9 | [prod-runtime-browse-check.sql](../sql/checks/school-postgres/postflight/prod-runtime-browse-check.sql) | Prod **browse** login (`psql`) | Confirms non-owner login session, `0` rows on 4 browse tables, and no access to comments, audits, `CREATE`, or writes. |
| 10 | [prod-runtime-write-check.sql](../sql/checks/school-postgres/postflight/prod-runtime-write-check.sql) | Prod **write** login (`psql`) | Confirms non-owner login session, `0` rows on all 6 tables, and no `CREATE`, `DELETE` on `theses`/`files`, or `UPDATE` on `thesis_audits`. |
| 11 | [prod-public-release-postflight.sql](../sql/checks/school-postgres/postflight/prod-public-release-postflight.sql) | Prod DB owner | Verifies the 4 public-release columns, validated constraints (`theses_public_release_check`, expanded `field_key` and audit `event` checks), and browse/write role grants after fresh setup or migration. |

## Filesystem & app deployment (DCISM SSH)

1. **Create the isolated private PDF directory and confirm Bun version:**
   ```bash
   mkdir -p /data/users/s24103175/alexandria-data/prod/thesis-pdfs
   chmod 0700 /data/users/s24103175/alexandria-data/prod/thesis-pdfs
   ls -ld /data/users/s24103175/alexandria-data/prod/thesis-pdfs
   /usr/local/bin/bun --version
   ```
   Confirm `ls -ld` shows `drwx------` on a real directory (not a symlink) outside Apache's public web root. If `/usr/local/bin/bun --version` differs from `1.4.5` (pinned in `Alexandria/package.json`), confirm compatibility or request a runtime update from DCISM before proceeding.

2. **Deploy the reviewed release and build:**
   ```bash
   cd ~/alexandria.dcism.org/alexandria-prod
   git fetch && git checkout <reviewed-sha>

   cd Alexandria
   chmod 0600 .env.local
   /usr/local/bin/bun install
   /usr/local/bin/bun run build
   ```

3. **Restart only the production Custom App worker (port `20365`):**
   Do not launch a second `nohup` process alongside the DCISM Custom App supervisor, and never match bare `next-server` (staging runs on the same user account at port `20348`). Match the `bun` wrapper PID by port `20365`, then find its child `next-server` PID by `PPID`:
   ```bash
   ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20365([^0-9]|$)' | grep -v grep
   ```
   Inspect the child process whose `PPID` equals `<prod-bun-pid>`:
   ```bash
   ps -u "$USER" -o pid,ppid,args | awk -v p="<prod-bun-pid>" '$2 == p'
   ```
   Restart only those production PIDs so the supervisor respawns cleanly on port `20365`:
   ```bash
   kill <prod-bun-pid> <prod-next-pid>
   sleep 3
   ps -u "$USER" -o pid,ppid,args | grep -E 'bun.*--port[= ]20365([^0-9]|$)' | grep -v grep
   ```

4. **Check loopback and HTTPS reachability before smoke testing:**
   ```bash
   curl -sS -I -H 'Host: alexandria.dcism.org' http://127.0.0.1:20365/home
   curl -sS -I https://alexandria.dcism.org/home
   ```
   Confirm valid TLS, HTTP-to-HTTPS redirect, and that a wrong `Host` header is rejected by the DCISM Postgres guard.

## Live smoke test & clean-slate cleanup

1. Sign in as an approved owner/admin account at `https://alexandria.dcism.org` (using the shared Supabase Auth project).
2. Submit **1** temporary smoke-test thesis with a small PDF, verify it appears in the review queue, verify the PDF streams through the app (and is withheld when signed out if not yet accepted/completed), and record its exact numeric `id` and `<uuid>.pdf` filename.
3. Clean up the smoke-test record as the `alexandria_prod_db` schema owner inside a transaction (`DELETE FROM alexandria_prod_db.theses WHERE id = <smoke_test_thesis_id>;` after verifying `total_theses = 1` and logging its `storage_key` values from `alexandria_prod_db.thesis_files`). Confirm `ON DELETE CASCADE` clears all 5 child tables before committing.
   *(The earlier `prod-smoke-test-cleanup.sql` helper was removed. If you want the first real submission to start at `id = 1`, you may run `TRUNCATE ... RESTART IDENTITY` before opening submissions — never after real submissions exist.)*
4. Delete the logged `<uuid>.pdf` file from `/data/users/s24103175/alexandria-data/prod/thesis-pdfs` and confirm the directory is empty (`ls -la`).
5. Re-run [prod-schema-postflight.sql](../sql/checks/school-postgres/postflight/prod-schema-postflight.sql) and confirm `0` rows across all 6 tables before opening submissions.

## Rollback

- **Disable writes or DB access immediately:** Set `DCISM_POSTGRES_UPLOAD_ENABLED=false` (and/or `DCISM_POSTGRES_BROWSE_ENABLED=false`) in `~/alexandria.dcism.org/alexandria-prod/Alexandria/.env.local`, then restart **only** the port `20365` PIDs using the PPID-scoped commands above.
- **Preserve evidence:** Leave any committed `alexandria_prod_db` rows and files in `/data/users/s24103175/alexandria-data/prod/thesis-pdfs` intact for inspection and reconciliation.
- **Staging isolation:** Do not alter `alexandria_scratch`, port `20348`, or `/data/users/s24103175/alexandria-data/staging/thesis-pdfs` during a production rollback.
- **Previous hosting / shared Auth:** If rolling back public traffic to the previous hosting endpoint, follow the approved DNS/Supabase Site URL plan handled in the separate email/SMTP/DNS track.
