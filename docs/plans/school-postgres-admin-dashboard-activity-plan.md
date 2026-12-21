# Plan: Admin Dashboard & Activity Log Migration to DCISM PostgreSQL

> [!TIP]
> **Plan Status: READY** — Decisions 1–3 resolved (1A, 2A, 3.1A, 3.2C1, 3.3A, plus Phase 1 scratch indexes). Implementing Phases 1–3; verification remains pending human approval.

**Target Feature:** `/admin/dashboard`, `/admin/activity`, `Alexandria/lib/services/admin-dashboard-service.ts`, `Alexandria/lib/services/admin-activity-service.ts`, and related school queue links  
**Related Docs:** [School Review Role and Approval Policy](../decisions/school-review-role-and-approval-policy.md) · [School Postgres Data Migration Plan](../reports/2026-12-02-school-postgres-data-migration-plan.md) · [User & Role Management Plan](../reports/2026-12-14-deferred-school-postgres-user-management-plan.md)

---

## 1. Concrete Onboarding: How Admin Dashboard & Activity Log Work Today

Unlike `/school/review`, `/admin/dashboard` and `/admin/activity` currently **always read from Supabase**, even when `DCISM_POSTGRES_BROWSE_ENABLED=true` and `DCISM_POSTGRES_UPLOAD_ENABLED=true`.

### Routes & Sidebar Behavior

| Route / Component | File | Current Behavior |
| --- | --- | --- |
| `/admin` index | `Alexandria/app/admin/page.tsx` | Redirects to `/admin/dashboard`. |
| Admin layout & sidebar | `Alexandria/app/admin/layout.tsx`, `Alexandria/app/admin/_components/admin-sidebar.tsx` | Checks `isSchoolThesisUploadEnabled()`. Always shows `Dashboard` (`/admin/dashboard`). When `isSchoolUploadEnabled` is `true`, adds `Review queue` (`/school/review`) and `My Submissions` (`/school/submissions`), and points `Contribute` to `/school/upload`. |
| `/admin/review` index | `Alexandria/app/admin/review/page.tsx` | Redirects to `/school/review` when `isSchoolThesisUploadEnabled()` is `true`, otherwise `/admin/dashboard?status=for_review`. |
| `/admin/dashboard` | `Alexandria/app/admin/dashboard/page.tsx`, `Alexandria/app/admin/_components/admin-dashboard-view.tsx` | Parses `status`, `department`, `q`, `scope` (`title` \| `author`), `research_area`, `page` (`limit = 20`). Fetches `getAdminDashboardSnapshot()` and `listReviewSubmissions(...)` from Supabase. |
| `/admin/activity` | `Alexandria/app/admin/activity/page.tsx`, `Alexandria/app/admin/_components/admin-activity-view.tsx` | Reachable via `"View all activity"` on the dashboard. Parses `page` (`limit = 20`) and calls Supabase `listAdminActivity(...)`. |

### Exact Data Contracts Currently Expected by the UI

1. **`AdminDashboardSnapshot` (`admin-dashboard-service.ts` ← RPC `get_admin_dashboard_snapshot`)**:
   - `viewer.profile_name` (overridden in TS from `requireRole(["admin", "moderator"])`)
   - `metrics.total_research` (count of `theses` where `review_status <> 'trashed'`)
   - `metrics.pending_docs` (count of `theses` where `review_status = 'for_review'`)
   - `recent_activity`: top 5 `thesis_audits` joined with `theses.title` (fallback `"Untitled thesis"`) and actor `profile_name` (fallback `"Unknown user"`), ordered `updated_at DESC, id DESC`.
   - `research_by_department`: `{ department, count }[]` for non-trashed `theses`, ordered `count DESC, department ASC`.
   - `recent_uploads`: populated by Supabase RPC, mapped in `AdminDashboardSnapshot`, currently **not rendered** by `AdminDashboardView`.
2. **Submission Queue (`review-service.ts:listReviewSubmissions`)**:
   - Returns `{ items: ReviewSubmissionListItem[], meta: PaginationMeta }`.
   - **Important:** `school-review-service.ts` **already implements** `listSchoolReviewSubmissions()` against `alexandria_scratch` with the exact same `ReviewSubmissionListItem[]` + `PaginationMeta` shape!
3. **Activity Log (`admin-activity-service.ts:listAdminActivity` ← RPC `get_admin_activity_page`)**:
   - Returns `{ items: AdminActivityItem[], meta: PaginationMeta }` ordered `updated_at DESC, id DESC`.

---

## 2. Readiness Assessment: What DCISM Postgres Already Has vs. Gaps

**Current readiness:** **High (core tables, audits, queue query, and SQL grants already exist).**

### Already Present in `alexandria_scratch` & School Services

- **Tables:** `alexandria_scratch.theses`, `thesis_authors`, `thesis_tags`, `thesis_files`, `thesis_review_comments`, and `thesis_audits` (all 7 audit events: `submitted`, `comment_added`, `comment_addressed`, `status_changed`, `metadata_edited`, `pdf_replaced`, `resubmitted`).
- **Write-login Grants (`docs/sql/school-postgres/grant-scratch-review-write.sql`):** `write_login` (`getSchoolWritePool()`) **already has `SELECT` on `theses`, `thesis_authors`, `thesis_review_comments`, and `thesis_audits`**—so **no new SQL grants are needed** if dashboard & activity are gated on `isSchoolThesisUploadEnabled()`.
- **Queue Query:** `listSchoolReviewSubmissions()` in `school-review-service.ts` already exists.
- **Actor Name Hydration:** `loadSupabaseUserNames()` in `school-review-service.ts` already batch-resolves `profile_name` from Supabase `public.users` by UUID until the separate `users` table migration lands.

### Exact Gaps & Risks to Resolve

| Gap | Detail | Impact if Unaddressed |
| --- | --- | --- |
| **Hardcoded `/admin/review/${id}` links** | `AdminDashboardView` (lines 111 & 461) and `AdminActivityView` (line 51) link directly to `/admin/review/${id}`. | Because numeric thesis IDs overlap between Supabase and `alexandria_scratch`, switching `/admin/dashboard` or `/admin/activity` to DCISM Postgres would open the **wrong** Supabase thesis (or 404) on click unless links target `/school/review/${id}` (or `/admin/review/[id]` switches cleanly). |
| **Missing snapshot & activity queries** | No `getSchoolAdminDashboardSnapshot()` or `listSchoolAdminActivity()` exists yet. | `/admin/dashboard` and `/admin/activity` continue showing stale Supabase counts/audits even in school/staging mode. |
| **Pool permission boundary (`browse_login` vs `write_login`)** | `browse_login` (`getSchoolPool()`) has **no** `SELECT` on `thesis_audits` or `thesis_review_comments`. | School dashboard/activity must either require `isSchoolThesisUploadEnabled()` (`getSchoolWritePool()`) or expand `browse_login` grants. |
| **Moderator `trashed` audit edge case** | Supabase `get_admin_activity_page` does not filter out `trashed` theses, so a moderator clicking a `trashed` audit row hits `FORBIDDEN` in review detail. | Opportunity to decide whether to filter `t.review_status <> 'trashed'` for moderators in DCISM Postgres. |
| **Author search parity** | `listSchoolReviewSubmissions` matches `a.contribution_role = 'author'`; Supabase `search_review_submission_ids_v2` matches any `thesis_authors` row (including advisers). | Minor filter difference when searching by `scope=author`. |
| **Missing global audit & status indexes** | `add-scratch-review-tables.sql` indexes `thesis_audits(thesis_id, updated_at DESC, id DESC)`, not global `(updated_at DESC, id DESC)`. | Sequential scan on `thesis_audits` as audit history grows (fast in staging, worth indexing cleanly). |
| **Deferred Teaser Cover UI state** | School upload (`ThesisUploadWizard`), school review (`showTeaserSection={false}`), and school corrections currently hide teaser covers silently. | UI should surface a clear `"Unavailable for now"` indicator where teaser covers are deferred so users know it is intentional. |

---

## 3. Architecture Decisions (Blocking Gates)

### Phase 1: Routing & Isolation Strategy

> [!IMPORTANT]
> **Decision 1: Unified `/admin/*` Flag Dispatch vs. Separate `/school/*` Routes** — *Resolved: **Option A**.*
>
> - A) **Keep `/admin/dashboard` and `/admin/activity` as the canonical URLs; switch data loaders inside them when `isSchoolThesisUploadEnabled()` is `true`, and pass `reviewBasePath="/school/review"` (or `"/admin/review"`) to views** — Matches `AdminSidebar`, `getPostAuthDestination`, `ProfilePage`, and `app/admin/actions.ts` `revalidatePath` with zero duplicated pages.
> - B) **Create `/school/dashboard` and `/school/activity` (matching `/school/review` and `/school/submissions`)** — Keeps `/admin/*` purely Supabase, but requires updating `AdminSidebar`, `WorkspaceSidebar`, `getPostAuthDestination`, and `app/admin/actions.ts` so staff aren't dropped onto Supabase `/admin/dashboard` after login.
>
> ✅ *Selected: Option A — staff already land on `/admin/dashboard` via `getPostAuthDestination` and `AdminSidebar`; passing `reviewBasePath` prevents any cross-DB ID collision while keeping navigation unified.*

> [!IMPORTANT]
> **Decision 2: Feature Gate & Pool Choice** — *Resolved: **Option A**.*
>
> - A) **Gate school dashboard & activity on `isSchoolThesisUploadEnabled()` and query via `getSchoolWritePool()`** — Requires **zero new SQL grants** (`write_login` already has `SELECT` on `theses`, `thesis_authors`, `thesis_review_comments`, and `thesis_audits`) and stays aligned with `/school/review`.
> - B) **Run school dashboard & activity whenever `isSchoolThesisBrowseEnabled()` is `true`** — Would require expanding `grant-scratch-browse-login.sql` so `browse_login` can read `thesis_review_comments` and `thesis_audits`, and breaks when `write_login` credentials are absent.
>
> ✅ *Selected: Option A — staff review/activity/dashboard only make sense when the write/review workflow (`isSchoolThesisUploadEnabled()`) is enabled, and `write_login` already holds the exact `SELECT` permissions.*

> [!IMPORTANT]
> **Decision 3: Moderator `trashed` Audits, Adviser Search & `recent_uploads` Parity** — *Resolved: **3.1 A, 3.2 C1, 3.3 A**.*
>
> | Choice | Option A | Option B / C | Selected |
> | --- | --- | --- | --- |
> | Moderator `trashed` audits | Exclude `t.review_status = 'trashed'` for moderators | Mirror Supabase (include all `thesis_audits`) | **Option A** (prevents dead `FORBIDDEN` links for moderators) |
> | Author / adviser search | Keep `contribution_role = 'author'` only | **C1:** Add dedicated `scope=adviser` (`contribution_role = 'adviser'`) in school mode UI + `listSchoolReviewSubmissions()`, keeping `scope=author` as authors only | **Option C1** (school-only `"Adviser"` option leaves Supabase untouched) |
> | `recent_uploads` in DTO | Return `recent_uploads: []` (unused by UI) | Query top 5 non-trashed uploads | **Option A** (no wasted query) |

---

## 4. Phased Implementation Plan

### Phase 1 — Optional Scratch Index & Service Layer (`Alexandria/lib/services/`)
- [x] *(Optional additive SQL)* Add `docs/sql/school-postgres/add-scratch-dashboard-indexes.sql` creating `thesis_audits_updated_id_idx (updated_at DESC, id DESC)` and `theses_status_created_idx (review_status, created_at DESC, id DESC)`.
- [x] Add `school-admin-dashboard-service.ts` (`getSchoolAdminDashboardSnapshot`) and `school-admin-activity-service.ts` (`listSchoolAdminActivity`), mirroring `AdminDashboardSnapshot` and `listAdminActivity` contracts, reusing `loadSupabaseUserNames()` via `school-user-names.ts` (and later joining local `users` once [User & Role Management Plan](../reports/2026-12-14-deferred-school-postgres-user-management-plan.md) lands).
- [x] Reuse existing `listSchoolReviewSubmissions()` in `school-review-service.ts` for `/admin/dashboard` queue results and extend it with `searchScope: "adviser"`.

### Phase 2 — Route & Component Wiring (`Alexandria/app/admin/`)
- [x] Update `Alexandria/app/admin/dashboard/page.tsx` and `Alexandria/app/admin/activity/page.tsx` to dispatch to the school services when `isSchoolThesisUploadEnabled()` is `true`.
- [x] Add `reviewBasePath` prop (default `"/admin/review"`, `"/school/review"` in school mode) and `supportsAdviserSearch` prop to `AdminDashboardView` and `AdminActivityView` so queue `Review` buttons and `Recent Activity` items never cross DB boundaries and `"Adviser"` search appears only in school mode.
- [x] *(Deferred Teaser UI placeholder)* Where `showTeaser={false}` or `showTeaserSection={false}` hides teaser thumbnails in `StepUpload`, `StepReview`, `ReviewDetailClient`, and `MemberCorrectionClient`, render a muted `"Unavailable for now"` note instead of silently omitting the field (already completed on `main`).

### Phase 3 — Unit & Component Tests
- [x] Add Vitest suites for `getSchoolAdminDashboardSnapshot`, `listSchoolAdminActivity`, and `listSchoolReviewSubmissions` adviser search (metrics excluding `trashed`, department counts, pagination bounds, actor fallback `"Unknown user"`, moderator `trashed` handling).
- [x] Add component/page tests verifying `AdminDashboardView`, `AdminActivityView`, `AdminDashboardPage`, and `AdminActivityPage` dispatch cleanly and render `/school/review/<id>` links when `reviewBasePath="/school/review"`.

---

## 5. Constitution Compliance Check

- **Knowledge-First:** Grounded directly in `admin-dashboard-service.ts`, `admin-activity-service.ts`, `school-review-service.ts`, `admin-dashboard-view.tsx`, `admin-activity-view.tsx`, `admin-sidebar.tsx`, `add-scratch-review-tables.sql`, and `grant-scratch-review-write.sql`.
- **SOLID / DRY:** Reuses existing `listSchoolReviewSubmissions()`, `loadSupabaseUserNames()`, and UI components (`AdminDashboardView`, `AdminActivityView`) instead of duplicating views under `/school/dashboard`.
- **Verification Gate:** Phases 1–3 code and tests are written; SQL execution, test runs, typecheck/lint/build verification, and commits remain pending human review approval.
