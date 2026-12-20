# Handoff: DCISM Production Code Isolation, Database Setup & Server Runtime

**Date:** 2026-12-20  
**Workspace:** `C:\Users\Peace\Documents\vscode\Personal Projects\Alexandria - DCISM Thesis Repository`  
**Orchestrator Conversation:** Tracked by the Sign-Up Modernization & Orchestrator session (`fd08e076-67e6-48bc-b6a8-eb9f546c7db4`)  
**Next Focus:** Parameterize staging-only code boundaries (`STAGING_HOST`, `alexandria_scratch`), prepare and verify the clean-slate production DCISM PostgreSQL schema/grants using the same preflight/postflight discipline, and configure the separate production app folder/runtime on `ver.dcism.org`.

---

## 1. Decisions Already Locked In

1. **Shared Supabase Project (Option B):** Production and staging share the existing Supabase project (`fwqeevjyglgynaccdiyz`) for authentication (`auth.users`) and user profiles/roles/deactivation (`public.users`). Do **not** migrate users to DCISM PostgreSQL.
2. **Supabase Production Redirect URLs:** Already configured in Supabase Dashboard by the owner.
3. **Email Delivery / SMTP / DNS Track:** Handled in a separate dedicated conversation (the app currently relies on Supabase's built-in email for low-volume testing while custom Resend/SMTP + DNS/IT coordination is resolved separately). Do **not** block production DB/code isolation on SMTP.
4. **Clean-Slate Launch:** Production starts **empty** (zero thesis row migration from Supabase or staging). After cutover, the owner will perform one live smoke-test upload in production and delete it afterward before opening submissions.
5. **Backups:** Explicitly deferred as an open decision to revisit after production hosting is live.
6. **Infrastructure Ownership:** The project owner holds the Supabase organization, DCISM server credentials (`ver.dcism.org`), and PostgreSQL admin login, and will coordinate with the DCISM IT administrator for host/DNS/panel needs.

---

## 2. Existing Docs & SQL Baseline to Inspect First

Do **not** reinvent deployment procedures or ad-hoc SQL. Read these existing repository docs first:

- **Staging Server & Supervisor Layout:** [dcism-staging-deployment-runbook.md](../plans/dcism-staging-deployment-runbook.md) — documents `ver.dcism.org` (`port 22072`, user `s24103175`), Bun supervisor command, `127.0.0.1:20348`, `.env.local` layout, and safe PID restart steps.
- **Pilot Release Routing (Directly Relevant):** [dcism-release-routing.md](../plans/dcism-pilot/dcism-release-routing.md) & [dcism-pilot/README.md](../plans/dcism-pilot/README.md) — covers separating staging vs. pilot/production routing and retiring hardcoded staging assumptions.
- **Earlier Production Cutover Runbook:** [dcism-production-cutover-runbook.md](../plans/dcism-production-cutover-runbook.md) — *(Note: this earlier 2026-12-05 runbook assumed `DCISM_POSTGRES_BROWSE_ENABLED=false` with thesis data on Supabase; update/supersede the backend-flag section for DCISM PostgreSQL production.)*
- **Hosting & Postgres Migration Plans:** [school-hosting-and-backend-transition-plan.md](../plans/school-hosting-and-backend-transition-plan.md), [school-postgres-data-migration-plan.md](../plans/school-postgres-data-migration-plan.md), [school-postgres-connection-and-import-preflight.md](../plans/school-postgres-connection-and-import-preflight.md), and [local-dev-dcism-postgres-tunnel-plan.md](../plans/local-dev-dcism-postgres-tunnel-plan.md).
- **SQL Ledger & Existing Scratch Chain:**
  - Ledger: [docs/sql/README.md](../sql/README.md)
  - Schema & feature migrations currently targeting `alexandria_scratch`:
    - [school-postgres-scratch-browse.sql](../sql/changes/school-postgres-scratch-browse.sql)
    - [add-scratch-thesis-files.sql](../sql/school-postgres/add-scratch-thesis-files.sql)
    - [add-scratch-upload-columns.sql](../sql/school-postgres/add-scratch-upload-columns.sql)
    - [add-scratch-review-tables.sql](../sql/school-postgres/add-scratch-review-tables.sql)
    - [add-scratch-dashboard-indexes.sql](../sql/school-postgres/add-scratch-dashboard-indexes.sql)
  - Scoped Role Grants:
    - [grant-scratch-browse-login.sql](../sql/school-postgres/grant-scratch-browse-login.sql)
    - [grant-scratch-thesis-files-browse.sql](../sql/school-postgres/grant-scratch-thesis-files-browse.sql)
    - [grant-scratch-upload-login.sql](../sql/school-postgres/grant-scratch-upload-login.sql)
    - [grant-scratch-review-write.sql](../sql/school-postgres/grant-scratch-review-write.sql)
  - Preflight & Postflight Checks: all scripts under `docs/sql/checks/school-postgres/preflight/` and `docs/sql/checks/school-postgres/postflight/`. *(Keep `profile_links` ungranted/unused per [user-management-ownership-and-migration-audit.md](../decisions/user-management-ownership-and-migration-audit.md).)*

---

## 3. Code Audit: Staging-Only Coupling to Isolate

### A. Hardcoded Staging Hostname
- **[school-thesis-browse.ts](../../Alexandria/lib/services/school-thesis-browse.ts)** (`L15`, `L42`):
  - `const STAGING_HOST = "alexandria-staging.dcism.org";`
  - `isSchoolThesisBrowseEnabled()` (and by extension `isSchoolThesisUploadEnabled()`) returns `false` for any non-staging production domain (e.g., `alexandria.dcism.org`), causing production requests to silently fall back to Supabase.
  - **Fix:** Replace `STAGING_HOST` with an env-driven host allowlist (e.g., `DCISM_POSTGRES_ALLOWED_HOSTS` comma-separated, defaulting safely or failing closed when unset in production), while keeping the non-production `DCISM_POSTGRES_ALLOW_LOCALHOST=true` loopback guard strict.
- Related tests to update: [school-thesis-browse.test.ts](../../Alexandria/lib/services/school-thesis-browse.test.ts), [thesis-service.test.ts](../../Alexandria/lib/services/thesis-service.test.ts).

### B. Hardcoded `alexandria_scratch` Schema Across 6 Service Files
All school PostgreSQL queries hardcode `alexandria_scratch.<table_name>`:
- [school-thesis-browse.ts](../../Alexandria/lib/services/school-thesis-browse.ts)
- [school-thesis-detail.ts](../../Alexandria/lib/services/school-thesis-detail.ts)
- [school-submission-service.ts](../../Alexandria/lib/services/school-submission-service.ts)
- [school-review-service.ts](../../Alexandria/lib/services/school-review-service.ts)
- [school-admin-dashboard-service.ts](../../Alexandria/lib/services/school-admin-dashboard-service.ts)
- [school-admin-activity-service.ts](../../Alexandria/lib/services/school-admin-activity-service.ts)
- Also update `application_name` (`"alexandria-staging-browse"` / `"alexandria-staging-upload"`) in [school-thesis-browse.ts](../../Alexandria/lib/services/school-thesis-browse.ts) and [school-thesis-upload-config.ts](../../Alexandria/lib/services/school-thesis-upload-config.ts).
- **Fix:** Centralize schema resolution in [school-postgres-config.ts](../../Alexandria/lib/services/school-postgres-config.ts) with strict identifier validation (e.g., allowlist or `/^[a-z_][a-z0-9_]*$/` check before using `sql(schema)` or qualified table helpers) so staging can run `alexandria_scratch` while production runs a dedicated production schema (e.g., `alexandria` or `alexandria_prod`) from the same codebase.

### C. Check Legacy Supabase Thesis Paths
- Review [legacy-thesis-access.md](../plans/dcism-pilot/legacy-thesis-access.md) to ensure production users cannot accidentally fall back to stale Supabase thesis tables when `DCISM_POSTGRES_BROWSE_ENABLED=true`.

---

## 4. Database, Storage & DCISM Runtime Checklist

### Database Setup (Run Same Preflight/Postflight Discipline)
1. Confirm DCISM PostgreSQL database/role slot capacity for production (dedicated production database/schema + dedicated least-privilege `browse` and `write` logins, separate from `alexandria_scratch`).
2. Run catalog/login preflight checks in Adminer/`psql` first—never assume live state from local SQL files.
3. Produce clean, reviewed production SQL scripts (under `docs/sql/school-postgres/` per `docs/sql/README.md`) to create the production schema tables, columns, and indexes, then grant minimal `SELECT` (`browse`) and scoped read/write (`write`) privileges.
4. Run the matching postflight checks (`PUBLIC` has zero grants, `browse` cannot write, `write` cannot alter DDL, zero rows at clean-slate baseline).

### File Storage & Runtime Slot on `ver.dcism.org`
1. **Separate Private PDF Root:** Create a new `chmod 0700` directory outside Apache's web root (e.g., `/data/users/<user>/alexandria-data/prod/thesis-pdfs`), completely isolated from `/data/users/<user>/alexandria-data/staging/thesis-pdfs`.
2. **Separate DCISM Custom App & Port:** Provision a production subdomain (e.g., `alexandria.dcism.org`) and dedicated loopback port (distinct from staging `20348`) in the DCISM panel, with Apache preserving `Host`, `X-Forwarded-Host`, and `X-Forwarded-Proto`.
3. **Production App Folder & `.env.local` (`chmod 0600`):**
   - Separate checkout/release directory from `~/alexandria-staging.dcism.org/alexandria-staging`.
   - Set `DCISM_POSTGRES_BROWSE_ENABLED=true`, `DCISM_POSTGRES_UPLOAD_ENABLED=true`, `DCISM_POSTGRES_ALLOWED_HOSTS`, `DCISM_POSTGRES_SCHEMA`, production DB credentials, production `DCISM_THESIS_PDF_DIR`, `DCISM_POSTGRES_ALLOW_LOCALHOST=false`, and shared Supabase env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
4. **Process Supervision & Upload Reliability:**
   - Verify Bun supervisor auto-restarts production cleanly across SSH logout and crashes.
   - Verify 10 MiB PDF uploads (`bodySizeLimit: "11mb"`) and `/api/school/theses/[id]/file` streaming work through Apache without `503` timeouts.
5. **Clean-Slate Production Smoke Test:**
   - Submit 1 test thesis, review/flag/resubmit/approve, verify PDF preview/download, and then remove the test DB rows + test PDF file so production starts clean.

---

## 5. Verification & Rules Reminder

- **Always follow BALAI OS rules:** Do **not** run terminal/PowerShell commands without `bypass:` / explicit user approval, and stop for human review before running `typecheck`, `lint`, `vitest`, or `build` after code changes (`Human review approved; run verification.`).
- **Never commit or print secrets** (`.env.local`, DB passwords, `SUPABASE_SERVICE_ROLE_KEY`).
- **First Move for Next Agent:** Read [dcism-staging-deployment-runbook.md](../plans/dcism-staging-deployment-runbook.md), [dcism-release-routing.md](../plans/dcism-pilot/dcism-release-routing.md), and [school-postgres-config.ts](../../Alexandria/lib/services/school-postgres-config.ts), then align with the user on the target production hostname, schema name, and DB role naming before editing code or drafting production SQL.
