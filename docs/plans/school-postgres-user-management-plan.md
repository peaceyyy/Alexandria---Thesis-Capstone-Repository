# Plan: User & Role Management Migration to DCISM PostgreSQL

> [!WARNING]
> **Plan Status: PENDING DECISIONS** — 4 decision gates require your input before implementation begins. This document is planning and onboarding only; no application code or database changes have been made.

**Target Feature:** `/admin/users`, `/admin/members`, `/admin/moderators`, `Alexandria/lib/services/user-service.ts`, and `Alexandria/lib/services/auth-service.ts` profile/role/deactivation integration  
**Related Docs:** [School Hosting and Backend Transition Plan](school-hosting-and-backend-transition-plan.md) · [School Postgres Data Migration Plan](school-postgres-data-migration-plan.md) · [Supabase Access Audit](../reports/2026-12-01-alexandria-supabase-access-audit.md)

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
- `school-review-service.ts` (`loadSupabaseUserNames`) currently bridges the two databases by querying Supabase `public.users` via `createAdminClient()` to resolve `profile_name` for comment/audit UUIDs stored in `alexandria_scratch`.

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

## 3. Architecture Decisions (Blocking Gates)

### Phase 1: Identity Boundary & Schema Design

> [!IMPORTANT]
> **Decision 1: Auth vs. Profile Ownership** — *Choose one. Your answer determines how `auth-service.ts` and `user-service.ts` split.*
>
> - A) **Keep Supabase Auth for login/email verification; move `users` profile/role/deactivation table to DCISM Postgres** — Preserves Supabase `@usc.edu.ph` email confirmation and session cookies while moving user management, role checks, and name lookups (`loadSupabaseUserNames`) onto DCISM Postgres.
> - B) **Keep both Auth and `public.users` on Supabase permanently (DCISM Postgres stores only thesis records)** — Avoids cross-DB signup sync completely, at the cost of keeping a permanent runtime dependency on Supabase Database + `SUPABASE_SERVICE_ROLE_KEY` for user/reviewer lookups.
> - C) **Full Auth migration off Supabase (build custom sessions, password hashing, and USC SMTP email verification on DCISM)** — Eliminates Supabase completely, but requires building and auditing auth, password reset, email delivery, and migrating all existing passwords.
>
> ❓ *Kairou's lean: Option A — because you rely on Supabase email verification today, moving only `public.users` to DCISM Postgres removes all thesis/reviewer data dependencies on Supabase Database without rebuilding auth/SMTP.*

> [!IMPORTANT]
> **Decision 2: Cross-DB User Provisioning & Deactivation Sync (if Option A is chosen)** — *Choose one.*
>
> - A) **Eager insert on `registerMember()` + lazy idempotent `ON CONFLICT (id) DO NOTHING` upsert in `resolveCurrentUser()`** — Ensures newly signed-up accounts appear in `/admin/users` immediately while guaranteeing any edge-case auth user self-heals on first login.
> - B) **Lazy upsert on first verified login only** — Zero risk of unverified signups cluttering `/admin/users` or failing a dual-write during registration, at the cost of new registrants not appearing in `/admin/users` until they confirm email and sign in once.
> - C) **Deactivation via DCISM Postgres `deactivated_at` only vs. also calling Supabase Auth Admin `ban_duration`** — Per-request `resolveCurrentUser()` sign-out matches current Supabase behavior; optionally pairing with `auth.admin.updateUserById` blocks JWT refresh at Supabase Auth too.
>
> ❓ *Kairou's lean: Option A + per-request `deactivated_at` check (with optional Supabase Admin ban hook) — gives immediate visibility in `/admin/users` and self-heals any missed signup write.*

> [!IMPORTANT]
> **Decision 3: DCISM Schema Target, Pool Boundary & Feature Gate** — *Choose one.*
>
> - A) **Use `alexandria_scratch.users` (for staging) and a dedicated server-only `auth/admin` Postgres login (or `write_login`), gated behind a dedicated `DCISM_POSTGRES_USERS_ENABLED` flag** — Keeps `DCISM_POSTGRES_BROWSE_USER` strictly isolated from PII (`email`, `usc_id`) and lets you verify user migration independently of thesis browse/upload.
> - B) **Tie directly into `isSchoolThesisUploadEnabled()` and use `getSchoolWritePool()`** — Fewer env vars and pools to provision, assuming `write_login` is allowed to read/write `users` whenever school upload is on.
>
> ❓ *Kairou's lean: Option A for schema/flag isolation (`DCISM_POSTGRES_USERS_ENABLED`) and never grant `users` PII to `browse_login` — keeps the staging blast radius reversible until backfill is verified.*

> [!NOTE]
> **Decision 4: Backfill & `profile_links` Disposition** — *Your context shapes the migration timing.*
>
> Do you want to export and backfill existing Supabase `public.users` rows (preserving UUIDs, roles, and `deactivated_by_user_id` history) into DCISM Postgres first so admins/moderators stay active, and retire `alexandria_scratch.profile_links` once `users` is live?
>
> ❓ *Example answers: "Yes, backfill existing Supabase users first and retire `profile_links`" / "Keep staging synthetic users only in scratch, backfill real users only for the production schema"*

---

## 4. Phased Implementation Plan (Draft — Do Not Execute Until Decisions Are Resolved)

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
- **Verification Gate:** Implementation, SQL execution, and test runs remain pending until Decisions 1–4 are resolved and human review approves execution.
