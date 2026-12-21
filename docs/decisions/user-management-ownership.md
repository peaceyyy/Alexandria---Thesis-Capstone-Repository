# User management ownership

**Status:** Accepted — **Decision 1 = Option B** (Keep Supabase Auth + `public.users`; defer DCISM PostgreSQL user migration)  
**Date:** 2026-12-14  
**Deferred technical blueprint:** [User management migration plan and audit](../reports/2026-12-14-deferred-school-postgres-user-management-plan.md)  
**Related Audit & Policies:** [Supabase Access Audit](../reports/2026-12-01-alexandria-supabase-access-audit.md) · [School Hosting & Backend Transition Plan](../reports/2026-10-05-school-hosting-and-backend-transition-plan.md) · [School Review Role and Approval Policy](school-review-role-and-approval-policy.md) · [SQL Change Ledger](../sql/README.md)

---

## 1. Decision Summary

1. **Selected Architecture (Now — Option B):** Keep **both authentication (`auth.users`) and user profiles/roles/deactivation (`public.users`) on Supabase** (`Alexandria/lib/services/auth-service.ts`, `Alexandria/lib/services/user-service.ts`). DCISM PostgreSQL (`alexandria_scratch`) remains **thesis- and review-data only**.
2. **Immediate Effect on Backfill & Staging Objects (Decision 4):** Backfilling Supabase `public.users` into DCISM PostgreSQL is **not needed and skipped**. `alexandria_scratch.profile_links` (`supabase_subject`, `source_role`, `source_active`, `imported_at`) stays ungranted (`REVOKE ALL ... FROM PUBLIC`) and unused at runtime.
3. **Why Option B Now:** DCISM hosting currently provides database/app hosting without managed backups, self-service auth UI, automated password-reset/SMTP ops tooling, or ample Postgres role administration. Keeping identity, RBAC guards, and deactivation enforcement in Supabase avoids cross-database signup synchronization and operational burden while the team focuses on core repository stability.
4. **Immediate Security Hardening Kept on Supabase:**
   - Dual-layer account deactivation using both `public.users.deactivated_at` and Supabase Auth Admin `ban_duration` (`"876000h"` / `"none"`), plus `"user_banned"` handling in `login()`.
   - Student identifier (`usc_id`) data minimization: keep `public.users.usc_id` nullable (`bigint NULL`), reject zero/all-zero placeholders (`"0"`, `"0000"`) during registration, strip non-positive values in `registerMember()`, and omit `usc_id` from `resolveCurrentUser()` and `/admin/users` `getUsers()` queries.
5. **Deferred Option A blueprint:** If identity storage moves to DCISM in the future, the [audited technical blueprint](../reports/2026-12-14-deferred-school-postgres-user-management-plan.md#6-audited-future-option-a-blueprint) records the proposed login synchronization, dedicated database role, PII isolation and backfill safeguards.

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
