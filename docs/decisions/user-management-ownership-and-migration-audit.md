# Architecture Decision & Future Migration Audit: User & Role Management Ownership

**Status:** Accepted — **Decision 1 = Option B** (Keep Supabase Auth + `public.users`; defer DCISM PostgreSQL user migration)  
**Date:** 2026-12-14  
**Related Plan:** [Plan: User & Role Management Migration to DCISM PostgreSQL](../plans/school-postgres-user-management-plan.md)  
**Related Audit & Policies:** [Supabase Access Audit](../reports/2026-12-01-alexandria-supabase-access-audit.md) · [School Hosting & Backend Transition Plan](../plans/school-hosting-and-backend-transition-plan.md) · [School Review Role and Approval Policy](school-review-role-and-approval-policy.md) · [SQL Change Ledger](../sql/README.md)

---

## 1. Decision Summary

1. **Selected Architecture (Now — Option B):** Keep **both authentication (`auth.users`) and user profiles/roles/deactivation (`public.users`) on Supabase** (`Alexandria/lib/services/auth-service.ts`, `Alexandria/lib/services/user-service.ts`). DCISM PostgreSQL (`alexandria_scratch`) remains **thesis- and review-data only**.
2. **Immediate Effect on Backfill & Staging Objects (Decision 4):** Backfilling Supabase `public.users` into DCISM PostgreSQL is **not needed and skipped**. `alexandria_scratch.profile_links` (`supabase_subject`, `source_role`, `source_active`, `imported_at`) stays ungranted (`REVOKE ALL ... FROM PUBLIC`) and unused at runtime.
3. **Why Option B Now:** DCISM hosting currently provides database/app hosting without managed backups, self-service auth UI, automated password-reset/SMTP ops tooling, or ample Postgres role administration. Keeping identity, RBAC guards, and deactivation enforcement in Supabase avoids cross-database signup synchronization and operational burden while the team focuses on core repository stability.
4. **Immediate Security Hardening Kept on Supabase:**
   - Dual-layer account deactivation using both `public.users.deactivated_at` and Supabase Auth Admin `ban_duration` (`"876000h"` / `"none"`), plus `"user_banned"` handling in `login()`.
   - Student identifier (`usc_id`) data minimization: keep `public.users.usc_id` nullable (`bigint NULL`), reject zero/all-zero placeholders (`"0"`, `"0000"`) during registration, strip non-positive values in `registerMember()`, and omit `usc_id` from `resolveCurrentUser()` and `/admin/users` `getUsers()` queries.
5. **Audited Future Option A Blueprint (Sections 4–6):** All engineering specifications for a future move of `users` to DCISM PostgreSQL (Decision 2 Option B, Decision 3 Option A with dedicated `DCISM_POSTGRES_USERS_USER`, strict PII isolation, and Decision 4 backfill/FK promotion) are frozen below so future database engineers can execute safely without re-litigating architecture boundaries.

---

## 2. Current Option B Baseline & Hardening Implemented

### 2.1 Active Service & Database Ownership

| Capability | Owner Today | Code / Schema Reference |
| --- | --- | --- |
| Sign-up, email verification (`@usc.edu.ph`), sessions | Supabase Auth (`auth.users`) | `Alexandria/lib/services/auth-service.ts` (`registerMember`, `login`, `logout`, `resolveCurrentUser`) |
| Profile rows, roles (`admin`, `moderator`, `member`), deactivation audit | Supabase Postgres (`public.users`) | `Alexandria/lib/services/user-service.ts`, `docs/sql/changes/admin-dashboard-backend.sql` |
| Deactivation enforcement | **Dual-layer:** live DB `deactivated_at` + RLS + Auth `ban_duration` | `user-service.ts` (`deactivateUser`, `reactivateUser`), `auth-service.ts` (`login`, `resolveCurrentUser`) |
| Cross-DB reviewer/owner name display for DCISM theses | Supabase `public.users` via `createAdminClient()` | `Alexandria/lib/services/school-user-names.ts` (`loadSupabaseUserNames`) → imported by `school-review-service.ts`, `school-admin-activity-service.ts`, `school-admin-dashboard-service.ts` |
| Thesis records, files metadata, review comments, audits | DCISM PostgreSQL (`alexandria_scratch`) | `Alexandria/lib/services/school-review-service.ts`, `Alexandria/lib/services/school-thesis-browse.ts` |

### 2.2 Deactivation Synchronization (`ban_duration`)

Previously, `deactivateUser()` only ran `admin_deactivate_user` RPC (`public.users.deactivated_at`), which allowed an existing Supabase Auth password or refresh token to keep authenticating against `auth.users` until `resolveCurrentUser()` checked `public.users` and called local `signOut()`.

Under the hardened Option B design:

- `deactivateUser(userId, reason)`:
  1. Runs `supabase.rpc("admin_deactivate_user", { target_user_id: userId, reason })` first.
  2. Calls `createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "876000h" })`.
  3. **Fail-closed semantics:** if `updateUserById` fails after `admin_deactivate_user` succeeds, **never** roll back `deactivated_at`; log the error via `console.error` and still return success (`ok(null)`) because `resolveCurrentUser()` and Postgres RLS (`current_user_is_active()`) continue rejecting every app/DB action.
- `reactivateUser(userId)`:
  1. Runs `supabase.rpc("admin_reactivate_user", { target_user_id: userId })`.
  2. Calls `createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "none" })`.
  3. Returns `SUPABASE_ERROR` if lifting the Auth ban fails so administrators know sign-in stays blocked in Supabase Auth.
- `login(email, password)`:
  - Maps Supabase Auth `error.code === "user_banned"` explicitly to `ACCOUNT_DEACTIVATED` (`"This account is deactivated. Contact an administrator to restore access."`), matching `resolveCurrentUser()`.

> [!NOTE]
> Any account deactivated *before* this code change was deployed may have `public.users.deactivated_at IS NOT NULL` while `auth.users.banned_until` is still `NULL`. Run [usc-id-and-users-audit.sql](../sql/checks/supabase/preflight/usc-id-and-users-audit.sql) query #3 in Supabase SQL Editor to count any mismatch without exposing PII.

### 2.3 `usc_id` Data Minimization Strategy

- **Database schema stays reversible:** `public.users.usc_id` remains `bigint NULL` (future-proof if university SSO/SIS integration ever requires USC ID lookup, while professors/alumni need none).
- **Zero-placeholder prevention:** `validateRegistrationInput()` (`Alexandria/lib/auth/auth-validation.ts`) trims `usc_id` and rejects all-zero inputs (`/^0+$/`, e.g. `"0"`, `"0000"`). `registerMember()` (`Alexandria/lib/services/auth-service.ts`) drops non-positive or non-integer `usc_id` values (`undefined`) before calling `supabase.auth.signUp()` so `handle_new_user()` writes `NULL` instead of `0`.
- **Hot-path omission:** Neither `/profile` (`Alexandria/app/profile/_components/profile-page.tsx`) nor `/admin/users` (`Alexandria/app/admin/_components/user-management-view.tsx`) renders `usc_id`. Both `resolveCurrentUser()` and `getUsers()` now omit `usc_id` from `.select(...)` and return `usc_id: null` to preserve existing `CurrentUser` / `UserAdminRow` TypeScript contracts without exposing student ID PII over RSC/network boundaries.

---

## 3. Triggers to Revisit Option A

Re-open the migration of `users` from Supabase to DCISM PostgreSQL only when one or more of the following hold:

1. **Departmental Infrastructure Support:** DCISM/USC IT provides managed PostgreSQL backups (automated snapshots/PITR), monitoring/alerting, and explicit PostgreSQL role/database slot allocation for a dedicated user-profile role (`DCISM_POSTGRES_USERS_USER`).
2. **University-Wide Scale / Compliance:** Institutional policy mandates keeping all USC student/faculty profile records (`email`, `usc_id`, roles, audit logs) exclusively inside university-operated databases rather than external SaaS DBs.
3. **Eliminating `SUPABASE_SERVICE_ROLE_KEY` Runtime Dependency:** The engineering team wants zero cross-DB runtime calls from DCISM thesis review/activity services (`loadSupabaseUserNames`) to Supabase PostgREST.

---

## 4. Audited Future Option A Blueprint (For Future Database Engineers)

When Option A is re-opened in the future, execute against the approved decisions below rather than redesigning from scratch.

### 4.1 Identity Split (Option A)

- **Supabase Auth stays as the IdP only:** Email/password auth, `@usc.edu.ph` domain signup, confirmation links, and password resets stay on Supabase Auth (`auth.users`).
- **DCISM PostgreSQL becomes system of record for app authorization:** `<target_schema>.users` owns `profile_name`, `email`, `usc_id`, `affiliation`, `role`, and deactivation audit fields (`deactivated_at`, `deactivation_reason`, `deactivated_by_user_id`).

### 4.2 Decision 2 = Option B: JIT Upsert on First Verified Login + Dual-Layer Deactivation

Do **not** insert into DCISM PostgreSQL during `registerMember()`. A dual-write on signup pollutes `/admin/users` with unverified/abandoned signups and creates partial-failure drift if `signUp()` succeeds while DCISM Postgres is briefly unreachable.

Instead, in `resolveCurrentUser()`:

1. Call `supabase.auth.getUser()`. If no session exists, return `ok(null)`.
2. Require verified email before provisioning (`user.email_confirmed_at` must be non-null; if unverified, reject before inserting a local profile).
3. Perform an idempotent **Just-In-Time (JIT) insert**:
   - Insert `(id, email, profile_name, usc_id, role, affiliation, created_at)` with `role` **hardcoded to `'member'`** (never trust mutable `user.user_metadata.role`) and `usc_id` sanitized (`> 0` or `NULL`).
   - Use `ON CONFLICT (id) DO NOTHING`.
   - Note edge case: if multiple concurrent requests race on the user's very first request, `ON CONFLICT (id) DO NOTHING` ensures the second request skips the insert and then reads the inserted row cleanly.
4. Select `(id, email, profile_name, role, affiliation, created_at, deactivated_at)` from `<target_schema>.users` (`usc_id` omitted unless an explicit future UI feature needs it).
5. If `deactivated_at IS NOT NULL`, call `await supabase.auth.signOut({ scope: "local" })` and return `ACCOUNT_DEACTIVATED`.
6. Keep `deactivateUser()` / `reactivateUser()` synchronizing `auth.admin.updateUserById(..., { ban_duration: "876000h" | "none" })` alongside DCISM PostgreSQL mutations.

### 4.3 Decision 3 = Option A: Dedicated Role, PII Isolation & Feature Gate

#### Feature Gate & Schema Target
- Gate all cutover behavior behind an independent server environment flag: `DCISM_POSTGRES_USERS_ENABLED` (`"true"` to enable; default off). **Never** couple user storage cutover to `isSchoolThesisUploadEnabled()`.
- Deploy and soak-test against staging schema `alexandria_scratch.users` first, then create the identical table in the production thesis schema.

#### Role Isolation (`DCISM_POSTGRES_USERS_USER`) vs. Panel Slot Constraints
- **Target security posture (recommended whenever DB role slots allow):** Provision a dedicated **server-only** role `DCISM_POSTGRES_USERS_USER` with its own connection pool (`getSchoolUsersPool()` / `server-only`), isolated from both:
  - `DCISM_POSTGRES_BROWSE_USER` (anonymous/public thesis search & catalog browse), and
  - `DCISM_POSTGRES_WRITE_USER` (thesis submission, upload, review comment, and admin thesis status mutations).
- **Why separate `DCISM_POSTGRES_USERS_USER` from `DCISM_POSTGRES_WRITE_USER`:**
  - Under Option A, role elevation (`member ↔ moderator`) and deactivation live in PostgreSQL without Supabase RLS. If thesis upload/review endpoints share a DB login that can `UPDATE users.role`, any SQL/route bug in thesis submission or review paths widens into privilege escalation across the whole repository.
  - Giving `DCISM_POSTGRES_USERS_USER` `SELECT`, `INSERT` (for JIT member provisioning), and column-scoped `UPDATE (role, profile_name, affiliation, usc_id, deactivated_at, deactivation_reason, deactivated_by_user_id)` — while withholding user write privileges from `DCISM_POSTGRES_WRITE_USER` — enforces least privilege at the database credential boundary.
- **Fallback caveat for constrained DCISM self-service hosting:** DCISM hosting has tight self-service PostgreSQL role/database slot limits. If an environment cannot allocate a third role slot, only fall back to `DCISM_POSTGRES_WRITE_USER` temporarily if **all** role/deactivation updates remain strictly parameterized inside audited `sql.begin(...)` transactions with row locks, and track separating `DCISM_POSTGRES_USERS_USER` as a pre-production blocker for university scale-out. **Never** grant user table PII access to `DCISM_POSTGRES_BROWSE_USER`.

#### PII Isolation (`DCISM_POSTGRES_BROWSE_USER`) & Name Lookup Replacement
- `email`, `usc_id`, and `deactivation_reason` are PII / sensitive administrative metadata and must **never** be selectable by `DCISM_POSTGRES_BROWSE_USER`.
- When DCISM Postgres owns `users`, retire runtime calls to `loadSupabaseUserNames()` (`Alexandria/lib/services/school-user-names.ts`) whenever `DCISM_POSTGRES_USERS_ENABLED=true`:
  - Option 1 (strictest): Grant `SELECT (id, profile_name)` — or `SELECT` on a minimal view `<target_schema>.user_public_names (id, profile_name)` — to `DCISM_POSTGRES_WRITE_USER` so review comments, audit histories, and dashboards join display names locally in Postgres **without** accessing `email`, `usc_id`, `role`, or `deactivation_reason`.
  - Option 2: Query `(id, profile_name)` exclusively from `getSchoolUsersPool()` (`DCISM_POSTGRES_USERS_USER`).

#### Application Guard Parity Checklist (Replaces Supabase RLS & RPCs)
Every guard currently enforced in `docs/sql/changes/admin-dashboard-backend.sql` (`admin_update_user_role`, `admin_deactivate_user`, `admin_reactivate_user`, `active_admin_reads_users`, `active_account_required`) **must** be re-implemented inside server-only `sql.begin(async (tx) => ...)` transactions using `SELECT ... FOR UPDATE` on both actor (where needed) and target row:
1. Actor must resolve via active session (`deactivated_at IS NULL`) with `role === 'admin'` (verified live in DB inside transaction before mutation).
2. `updateUserRole`: target must exist, target must not be `'admin'`, target `deactivated_at` must be `NULL` ("Reactivate the account before changing its role"), `new_role` must be `'member' | 'moderator'` only.
3. `deactivateUser`: `actor.id !== targetUserId` (no self-deactivation), target must not be `'admin'`, `reason.trim().length > 0`, and check remaining active admin count `>= 1` (defense-in-depth).
4. `reactivateUser`: target must exist, target must not be `'admin'`, clears `deactivated_at = NULL`, `deactivation_reason = NULL`, `deactivated_by_user_id = NULL`.
5. Pagination & role counts (`getUsers`, `getUserRoleCounts`): keep `/admin/users` accessible **only** to active `admin` accounts, never expose `/admin/users` data via `DCISM_POSTGRES_BROWSE_USER`, and keep `usc_id` omitted from `.select(...)` unless an approved feature requires it.

### 4.4 Decision 4: Backfill, Integrity Checks & `profile_links` Retirement

Follow this exact sequence when executing Option A:

1. **Backfill export from Supabase `public.users`:**
   - Preserve exact UUID `id`, `email`, `profile_name`, `NULLIF(usc_id, 0)` (converting any legacy `0` placeholders to `NULL`), `role` (preserving existing `admin`, `moderator`, `member` test and staff accounts), `affiliation`, `created_at`, `deactivated_at`, `deactivation_reason`, and `deactivated_by_user_id`.
   - Load rows either with `deactivated_by_user_id` inserted in a second pass (after all `users.id` PKs exist) or inside one transaction with `DEFERRABLE INITIALLY DEFERRED` self-FK so deactivated users whose admin actor sorts later alphabetically never fail FK insertion.
2. **Preflight & Postflight Checks (under `docs/sql/checks/`):**
   - `COUNT(*)` and per-role count (`admin`, `moderator`, `member`) exact match between Supabase `public.users` and DCISM `<target_schema>.users`.
   - `COUNT(*) FILTER (WHERE role = 'admin' AND deactivated_at IS NULL) >= 1`.
   - `COUNT(*) FILTER (WHERE usc_id = 0) = 0`.
   - Zero rows where `(deactivated_at IS NULL) <> (deactivation_reason IS NULL)`.
   - Zero orphan references across thesis tables (`theses.submitted_by_user_id`, `thesis_media.user_id`, `thesis_authors` user FK if present, `thesis_audits.changed_by_user_id`, `thesis_review_comments.created_by_user_id`).
   - Privilege verification (`has_table_privilege` / `has_column_privilege`) confirming `DCISM_POSTGRES_BROWSE_USER` has **zero** `SELECT` privilege on `email`, `usc_id`, `deactivation_reason`, `deactivated_at`, and `role`.
3. **Cutover & Cleanup:**
   - Enable `DCISM_POSTGRES_USERS_ENABLED=true` in staging first (`alexandria_scratch`), run E2E checks across login, verified JIT first login, `/admin/users` role edits, deactivation/reactivation (`ban_duration`), and reviewer comment names.
   - Only after soak-test stability, add foreign keys from thesis/review/audit tables to `users(id)` and `DROP TABLE IF EXISTS alexandria_scratch.profile_links;` (remember `docs/sql/README.md`: keep new migrations versioned in `docs/sql/school-postgres/` paired with preflight/postflight scripts in `docs/sql/checks/`, never adding ad-hoc files under `docs/sql/changes/`).

---

## 5. Deferred Reference SQL Appendix (DO NOT RUN UNDER OPTION B)

> [!CAUTION]
> **Reference Blueprint Only — Do NOT execute against DCISM PostgreSQL / pgAdmin while Decision 1 = Option B.**  
> Parameterize `<TARGET_SCHEMA>`, `<USERS_ROLE>`, `<WRITE_ROLE>`, and `<BROWSE_ROLE>` before staging/production review.

```sql
-- Future Option A Reference DDL (example target: alexandria_scratch or production thesis schema)
CREATE TABLE IF NOT EXISTS <TARGET_SCHEMA>.users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  profile_name text NOT NULL,
  usc_id bigint NULL CHECK (usc_id IS NULL OR usc_id > 0),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'admin')),
  affiliation text NOT NULL CHECK (affiliation IN ('student', 'professor', 'alumni')),
  created_at timestamptz NOT NULL DEFAULT NOW(),
  deactivated_at timestamptz NULL,
  deactivation_reason text NULL,
  deactivated_by_user_id uuid NULL REFERENCES <TARGET_SCHEMA>.users(id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT users_deactivation_state_consistent CHECK (
    (deactivated_at IS NULL AND deactivation_reason IS NULL AND deactivated_by_user_id IS NULL)
    OR
    (deactivated_at IS NOT NULL AND deactivation_reason IS NOT NULL AND length(btrim(deactivation_reason)) > 0)
  )
);

-- Column-minimal name lookup view for thesis review/audit joins (zero PII exposed).
CREATE OR REPLACE VIEW <TARGET_SCHEMA>.user_public_names AS
SELECT
  id,
  profile_name
FROM <TARGET_SCHEMA>.users;

-- Strict PII isolation boundaries.
REVOKE ALL ON TABLE <TARGET_SCHEMA>.users FROM PUBLIC;
REVOKE ALL ON TABLE <TARGET_SCHEMA>.users FROM <BROWSE_ROLE>;
REVOKE ALL ON TABLE <TARGET_SCHEMA>.users FROM <WRITE_ROLE>;

-- Dedicated user-service role privileges.
GRANT SELECT, INSERT ON TABLE <TARGET_SCHEMA>.users TO <USERS_ROLE>;
GRANT UPDATE (
  profile_name,
  usc_id,
  role,
  affiliation,
  deactivated_at,
  deactivation_reason,
  deactivated_by_user_id
) ON TABLE <TARGET_SCHEMA>.users TO <USERS_ROLE>;

-- Local join display-name lookup without exposing email, usc_id, or deactivation_reason.
GRANT SELECT ON TABLE <TARGET_SCHEMA>.user_public_names TO <WRITE_ROLE>;
```
