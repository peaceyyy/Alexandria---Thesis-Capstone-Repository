# Plan: User & Role Management Migration to DCISM PostgreSQL

> **Archive note:** Deferred proposal. The [accepted ownership decision](../decisions/user-management-ownership.md) keeps user management on Supabase and defines the conditions for revisiting this migration.

> [!NOTE]
> **Plan Status: DEFERRED (Decision 1 = Option B Selected)** — On **2026-12-14**, the project owner selected **Option B**: keep both authentication (`auth.users`) and user profiles/roles/deactivation (`public.users`) on **Supabase** for operational convenience while DCISM PostgreSQL handles thesis & review data. **Do not apply DCISM `users` DDL, backfill, or `school-user-service.ts` migration right now.**
>
> **Canonical decision:** [User management ownership](../decisions/user-management-ownership.md). The detailed deferred blueprint and reference SQL follow in this report.

**Target Feature:** `/admin/users`, `/admin/members`, `/admin/moderators`, `Alexandria/lib/services/user-service.ts`, and `Alexandria/lib/services/auth-service.ts` profile/role/deactivation integration  
**Related Docs:** [user management ownership decision](../decisions/user-management-ownership.md) · [School Hosting and Backend Transition Plan](2026-10-05-school-hosting-and-backend-transition-plan.md) · [School Postgres Data Migration Plan](2026-12-02-school-postgres-data-migration-plan.md) · [Supabase Access Audit](2026-12-01-alexandria-supabase-access-audit.md)

---

## 1. Concrete Onboarding: How User & Role Management Works Today

Understanding the current Supabase split prevents split-brain bugs (e.g., an admin being locked out on login or a deactivated user still browsing protected records).

### Routes & Access Guards

| Entry Point | File | Responsibility |
| --- | --- | --- |
| Admin layout | `Alexandria/app/admin/layout.tsx` | Calls `getCurrentUser()` and `isSchoolThesisUploadEnabled()`. Redirects `ACCOUNT_DEACTIVATED` to `/login?reason=account-deactivated`, guests to `/login`, and non-staff to `/home`. |
| Users layout | `Alexandria/app/admin/users/layout.tsx` | Restricts `/admin/users` strictly to `role === "admin"` (moderators are redirected to `/admin/dashboard`). |
| Sidebar link | `Alexandria/app/admin/_components/admin-sidebar.tsx` | Shows `User Management` (`/admin/users`) to `admin` only. Unlike `/school/review` and `/school/submissions`, `/admin/users` has no `requiresSchoolUpload` flag. |
| Role redirects | `Alexandria/app/admin/members/page.tsx`, `Alexandria/app/admin/moderators/page.tsx` | Redirect `/admin/members` → `/admin/users?role=member` and `/admin/moderators` → `/admin/users?role=moderator`. |
| Users page & view | `Alexandria/app/admin/users/page.tsx`, `Alexandria/app/admin/_components/user-management-view.tsx` | Loads `getUsers({ role, page, limit: 20 })` and `getUserRoleCounts()`. Displays 3 role tabs (`member`, `moderator`, `admin`), badge counts, `profile_name`, `email`, `affiliation`, and `StatusBadge` (`active`, `deactivated`, or `protected` for admins). |

### Service & Database Flow (Supabase)

1. **Reads (`Alexandria/lib/services/user-service.ts`)**:
   - `getUsers()` and `getUserRoleCounts()` guard with `requireRole(["admin"])` and query `public.users` via the cookie-bound SSR client (`createClient()`, **not** `createAdminClient()`), relying on Supabase RLS (`active_admin_reads_users` + `active_account_required` in `docs/sql/changes/admin-dashboard-backend.sql`).
2. **Mutations (`Alexandria/app/admin/actions.ts` → `user-service.ts`)**:
   - `updateUserRole` → RPC `public.admin_update_user_role(target_user_id, new_role)` (only `member ↔ moderator`; locks target `FOR UPDATE`; blocks `admin` or deactivated targets).
   - `deactivateUser` → RPC `public.admin_deactivate_user(target_user_id, reason)` (blocks self-deactivation and `admin` targets; requires non-empty `reason`; sets `deactivated_at`, `deactivation_reason`, `deactivated_by_user_id`).
   - `reactivateUser` → RPC `public.admin_reactivate_user(target_user_id)` (blocks `admin` targets; clears deactivation columns).
   - All three revalidate `/admin/dashboard` and `/admin/users`.
3. **Auth & Session Coupling (`Alexandria/lib/services/auth-service.ts`)**:
   - `registerMember()` calls `supabase.auth.signUp()` (enforcing `@usc.edu.ph` and email verification). Trigger `on_auth_user_created` (`public.handle_new_user()`) atomically inserts the `public.users` row with `role = 'member'`.
   - Every server request calls `getCurrentUser()` (`cache(resolveCurrentUser)`), which reads the Supabase Auth user **and** queries `public.users` live for `role` and `deactivated_at`.
   - Because `role` and `deactivated_at` are checked live on every request (not cached in JWT claims), role changes and deactivations take effect on the user's next request (`resolveCurrentUser()` signs out deactivated sessions locally and returns `ACCOUNT_DEACTIVATED`).

### How DCISM Postgres (`alexandria_scratch`) Interacts Today

- **Auth & users remain 100% on Supabase** (`| Auth: Supabase`).
- `alexandria_scratch.profile_links` (`docs/sql/changes/school-postgres-scratch-profile-links.sql`) stores only staging snapshot columns (`supabase_subject`, `source_role`, `source_active`, `imported_at`) and is explicitly ungranted (`REVOKE ALL ... FROM PUBLIC`) and never consulted at runtime.
- `school-user-names.ts` (`loadSupabaseUserNames`) currently bridges the two databases by querying Supabase `public.users` via `createAdminClient()` to resolve `profile_name` for comment/audit UUIDs stored in `alexandria_scratch` (imported by `school-review-service.ts`, `school-admin-activity-service.ts`, and `school-admin-dashboard-service.ts`).

---

## 2. Readiness Assessment & Exact Gaps

**Current readiness:** **Not ready for cutover without schema, sync, and pool-permission design.** Zero runtime user/profile/role code points to DCISM Postgres today.

| Area | Current Supabase State | DCISM Postgres (`alexandria_scratch`) Gap |
| --- | --- | --- |
| `users` table | `public.users` holds `id` (FK `auth.users`), `email`, `profile_name`, `usc_id`, `role`, `affiliation`, `created_at`, `deactivated_at`, `deactivation_reason`, `deactivated_by_user_id`. | Missing completely. `profile_links` lacks profile fields (`email`, `profile_name`, `usc_id`, `affiliation`) and deactivation audit columns. |
| Foreign keys | `theses`, `thesis_media`, `thesis_audits`, `thesis_authors`, and `thesis_review_comments` reference `public.users(id)`. | `submitted_by_user_id`, `user_id`, `created_by_user_id`, and `changed_by_user_id` are bare `uuid` columns with no FK to a local `users` table. |
| Authorization & RLS | Uses `auth.uid()`, `SECURITY DEFINER` RPCs, and RLS policies. | DCISM Postgres uses shared DB logins (`DCISM_POSTGRES_BROWSE_USER` read-only; `DCISM_POSTGRES_WRITE_USER` scoped write). Row locks (`FOR UPDATE`) and active-admin / no-self-deactivation / non-admin-target checks must live in explicit server transactions + SQL constraints. |
| PII & pool boundary | `createClient()` only reads `public.users` for active admins (or own row). | `DCISM_POSTGRES_BROWSE_USER` must **never** receive `SELECT` on user PII (`email`, `usc_id`, `deactivation_reason`). Meanwhile `getCurrentUser()` runs even on public browse/detail routes—so reading profile/role/deactivation from DCISM Postgres needs a separate server-only pool/login or `write_login` grant. |
| Cross-DB signup sync | `on_auth_user_created` trigger creates `public.users` atomically inside Supabase Postgres. | If `auth.users` stays in Supabase for email verification while `users` moves to DCISM Postgres, there is no cross-DB trigger. Needs an explicit provisioning + self-healing upsert strategy. |
| Review/Audit attribution | Single-DB SQL joins or RLS on `public.users`. | `school-review-service.ts` currently uses `SUPABASE_SERVICE_ROLE_KEY` (`loadSupabaseUserNames`). Moving `users` to DCISM Postgres lets comments/audits join locally in SQL. |

---

## 3. Resolved Decisions (2026-12-14) & Active Hardening Scope

The current ownership decision and the [deferred technical blueprint](#6-audited-future-option-a-blueprint) record the four original architecture gates:

| Gate | Resolution | Immediate Action (Now) | Future Option A Audit |
| --- | --- | --- | --- |
| **Decision 1** | **Option B (Stay on Supabase)** | Keep `auth.users` + `public.users` + `loadSupabaseUserNames` on Supabase; DCISM Postgres remains thesis-only. | Re-open only with departmental Postgres ops/backups or scale-out mandate. |
| **Decision 2** | **Option B + Dual-Layer Ban (Audited for Option A); Ban Hook Enabled Now** | Added `auth.admin.updateUserById(..., { ban_duration })` + `user_banned` handling in Supabase Option B path. | Future cutover uses JIT `ON CONFLICT (id) DO NOTHING` on first verified login (`role = 'member'`), never trusting metadata role. |
| **Decision 3** | **Option A + Dedicated Users Role (Audited for Option A)** | Kept `public.users.usc_id` nullable; rejected `"0"` placeholders; omitted `usc_id` from hot-path `.select(...)`. | Future cutover uses `DCISM_POSTGRES_USERS_ENABLED`, dedicated `DCISM_POSTGRES_USERS_USER` (unless DCISM slots force documented `write_login` fallback), `usc_id bigint NULL`, strict PII denial from `DCISM_POSTGRES_BROWSE_USER`, and `(id, profile_name)` local joins. |
| **Decision 4** | **Nullified under Option B** | Zero DCISM backfill; `alexandria_scratch.profile_links` stays unused/locked down. Added read-only Supabase audit SQL (`docs/sql/checks/supabase/preflight/usc-id-and-users-audit.sql`). | Future cutover exports Supabase `public.users` preserving UUIDs, all roles, and `deactivated_by_user_id` before FKs/cleanup. |

### Option B Hardening Checklist (Active Scope)
- [x] Add fail-closed Supabase Auth Admin `ban_duration` sync (`"876000h"` / `"none"`) to `deactivateUser()` / `reactivateUser()` in `Alexandria/lib/services/user-service.ts` and `"user_banned"` mapping in `Alexandria/lib/services/auth-service.ts`.
- [x] Minimize `usc_id` PII exposure (omit from `resolveCurrentUser()` and `getUsers()` selects; return `usc_id: null`) and prevent `"0"` placeholders in `validateRegistrationInput()` and `registerMember()`.
- [x] Add read-only Supabase preflight audit script at `docs/sql/checks/supabase/preflight/usc-id-and-users-audit.sql`.
- [x] Add Vitest unit coverage in `Alexandria/lib/services/user-service.test.ts`, `Alexandria/lib/auth/auth-validation.test.ts`, `Alexandria/features/admin/user-service-hardening.test.ts`, and `Alexandria/features/admin/auth-service-hardening.test.ts`.
- [ ] Human review & test verification (`bun run test:run` + Supabase SQL Editor run of `usc-id-and-users-audit.sql`).

---

## 4. Deferred Future Roadmap (Option A — Do Not Execute Under Option B)

> [!WARNING]
> **Deferred:** Execute Phases 1–3 below only if Decision 1 is flipped from Option B to Option A in the future. Follow the [audited technical blueprint](#6-audited-future-option-a-blueprint) and [reference SQL appendix](#7-deferred-reference-sql-appendix-do-not-run-under-option-b) below.

### Phase 1 — DCISM Postgres `users` Schema, Grants & Backfill
- [ ] Draft forward SQL migration in `docs/sql/school-postgres/` creating `users` with parity columns (`id`, `email`, `profile_name`, `usc_id`, `role`, `affiliation`, `created_at`, `deactivated_at`, `deactivation_reason`, `deactivated_by_user_id`) and constraints (`role IN ('member', 'moderator', 'admin')`, non-empty `deactivation_reason` when deactivated).
- [ ] Define least-privilege grants: explicitly keep `DCISM_POSTGRES_BROWSE_USER` denied from `users`; grant `SELECT, INSERT, UPDATE` (or column-scoped `UPDATE` on `role`, `deactivated_at`, `deactivation_reason`, `deactivated_by_user_id`) to the chosen server write/user role.
- [ ] Write preflight/postflight verification SQL scripts checking row counts, active admin count (`>= 1`), and valid `deactivated_by_user_id` self-references after backfill.

### Phase 2 — School User & Auth Profile Adapter (`Alexandria/lib/services/`)
- [ ] Add `school-user-service.ts` implementing `getSchoolUsers()`, `getSchoolUserRoleCounts()`, `updateSchoolUserRole()`, `deactivateSchoolUser()`, and `reactivateSchoolUser()` inside `sql.begin(...)` transactions with `SELECT ... FOR UPDATE`, preserving all 10 domain guards from `admin-dashboard-backend.sql`.
- [ ] Update `auth-service.ts` (`resolveCurrentUser()` and `registerMember()`) when the users flag is active to resolve profile/role/deactivation from DCISM Postgres (keeping Supabase Auth strictly for `getUser()`, `signUp()`, `signInWithPassword()`, and `signOut()`).
- [ ] Update `school-review-service.ts` to join local `users.profile_name` in SQL when DCISM `users` is enabled instead of calling `loadSupabaseUserNames()`.

### Phase 3 — UI Wiring, Error Parity & Tests
- [ ] Wire `Alexandria/app/admin/users/page.tsx`, `Alexandria/app/admin/actions.ts`, and `Alexandria/app/admin/users/layout.tsx` to dispatch cleanly when the users flag is enabled.
- [ ] Add Vitest unit tests covering: role-change bounds (`member <-> moderator`, admin/deactivated rejection), self-deactivation rejection, active-admin guard, lazy profile upsert on first login, and PII isolation from `browse_login`.

---

## 5. Constitution Compliance Check

- **Knowledge-First:** Grounded directly in `user-service.ts`, `auth-service.ts`, `_guards.ts`, `admin-dashboard-backend.sql`, `school-postgres-scratch-profile-links.sql`, and `school-review-service.ts`.
- **SOLID / Security by Default:** Keeps `DCISM_POSTGRES_BROWSE_USER` isolated from PII; enforces all role/deactivation invariants in server-side transactions backed by SQL constraints.
- **Verification Gate:** Implementation under Option B hardening is ready for human code review and test verification (`Human review approved; run verification.`). Future Option A cutover phases remain deferred.

---

## 6. Audited future Option A blueprint

When Option A is re-opened in the future, execute against the approved decisions below rather than redesigning from scratch.

### 6.1 Identity Split (Option A)

- **Supabase Auth stays as the IdP only:** Email/password auth, `@usc.edu.ph` domain signup, confirmation links, and password resets stay on Supabase Auth (`auth.users`).
- **DCISM PostgreSQL becomes system of record for app authorization:** `<target_schema>.users` owns `profile_name`, `email`, `usc_id`, `affiliation`, `role`, and deactivation audit fields (`deactivated_at`, `deactivation_reason`, `deactivated_by_user_id`).

### 6.2 Decision 2 = Option B: JIT Upsert on First Verified Login + Dual-Layer Deactivation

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

### 6.3 Decision 3 = Option A: Dedicated Role, PII Isolation & Feature Gate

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

### 6.4 Decision 4: Backfill, Integrity Checks & `profile_links` Retirement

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

## 7. Deferred reference SQL appendix (DO NOT RUN UNDER OPTION B)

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
