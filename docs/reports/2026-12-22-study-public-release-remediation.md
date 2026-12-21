# Study Public Release Remediation Implementation Plan

> **Archive note:** Completed remediation plan retained as implementation history. Remaining acceptance work is in the [public-release plan](../plans/study-public-release-plan.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task after all pending decisions are resolved. Steps use checkbox (`- [ ]`) syntax for tracking and follow BALAI OS Rule 7 (present modified code/test files for human review before running verification commands).

> [!TIP]
> **Plan Status: COMPLETED (Pass 1, Pass 2, and Pass 3)** — All Pass 1 remediation tasks (1–5) are implemented and verified. Subsequent follow-up fixes from the downstream UX/security audit (Pass 2 High/Medium items and Pass 3 Low/polish/demo/FAQ/doc-drift items) are tracked in [study-public-release-ux-audit.md](2026-12-22-study-public-release-ux-audit.md). Superseded Pass 1 UX details are noted below.

**Post-Pass-1 updates (see [study-public-release-ux-audit.md](2026-12-22-study-public-release-ux-audit.md)):**
- **Non-destructive drafts (supersedes Task 2/4 client clearing notes):** `MemberCorrectionClient`, `StepPublication`, and Admin Direct Edit no longer wipe hidden draft fields in memory on dropdown changes; stripping happens strictly at serialization and server normalization, and fields with moderator comments stay rendered (disabled) with a preserved-comment note.
- **`DatePicker` & accessibility:** Added `label`, `clearable`, and `disabled` props with `getCurrentCalendarDate()` fallback; hoisted `<TooltipProvider>` to `app/layout.tsx`, gated `· University only` on `progress != null`, and made `StudyProgressLabel` keyboard/touch-safe inside card links.
- **Explicit `""` clearing & centralized chronology:** Clients send `deployment_link: ""` to clear (server clears on non-capstones in both staging and prod); `conferencePresentedOn >= proposalApprovedOn` is centralized in `getProgressRequirementErrors`.
- **Pass 3 cleanup:** Resolved `willRevokePublicRelease` false positive on capstone `conference`, disabled non-applicable Direct Edit milestone/conference/deployment fields and WIP capstone `deployment_link`, differentiated `public_released`/`public_withdrawn` timeline icons, cleared stale notices on contributor edits, fixed collapsed `"Accepted"` tooltip, aligned `"Capstone 1"` hints and `"Presentation & Publication"` casing, lifted mobile drawer `faqOpen` state, wired `publicReleaseEnabled` through `/admin/demo`, unignored `vitest.config.mts`/`vitest.setup.ts`, and synced policy/plan/audit docs.

**Goal:** Resolve all High, Medium, and Low findings from the static code review of `study-public-release` while keeping staging (`alexandria_scratch`), production (`alexandria_prod_db`), and legacy Supabase paths isolated and well-tested.

**Architecture:** We split the fixes into five small, ordered slices: (1) restore Vitest coverage for `lib/` and `app/` tests with a `server-only` stub, (2) make upload step mapping and form validation dynamic across staging vs. production/Supabase and clear hidden state on progress/type switches, (3) replace implicit browse guest-detection with an explicit visibility scope and surface unverified (`NULL`) progress for staff reconciliation, (4) normalize server metadata downgrades, align release-revoking edits and UI/audit polish, and (5) expand unit tests across staging and production modes.

**Tech Stack:** Next.js 16 (App Router, Server Actions), TypeScript 5, Zod 4, React Hook Form 7, `postgres` (postgres.js), Vitest 4, React Testing Library.

**Spec:** `docs/plans/study-public-release-plan.md`

## Global Constraints

- Staging public-release behavior activates only when `isSchoolPublicReleaseEnabled()` is `true` (`DCISM_POSTGRES_SCHEMA === "alexandria_scratch"` and `APP_ENV !== "production"`).
- Production (`alexandria_prod_db`) and legacy Supabase paths must never reference `completed_on`, `conference_presented_on`, `public_released_at`, or `public_released_by` in SQL queries, and must keep Step 1 `Publication Date` working for `Completed` uploads.
- Do not add unrequested backwards-compatibility shims; update internal callers directly.
- Leave concurrent working-tree edits in `docs/guides/dcism-production-cutover-runbook.md`, `docs/guides/dcism-staging-deployment-runbook.md`, `docs/sql/checks/school-postgres/postflight/prod-smoke-test-cleanup.sql`, and `docs/sql/school-postgres/grant-prod-browse-login.sql` untouched unless explicitly instructed.
- Follow BALAI OS Rule 7: complete requested code and test edits first, stop to present modified files for human review, and run `vitest`, `eslint`, `tsc`, and `next build` only after explicit verification approval.

## Review Focus

1. **Completed upload in production/Supabase (`publicReleaseEnabled = false`) with blank `Publication Date` on Step 1**: Step 1 must reject advancing to Step 2 immediately and highlight `Publication Date` on Step 1 rather than trapping the user on Step 2.
2. **Staging upload switched from `Completed` to `Work in progress` (or `Thesis` to `Capstone`) after entering invalid/draft Step 2 dates or links**: Hidden fields must not block Step 7 submission and must not leak stale `completed_on`, `conference`, `conference_presented_on`, `publication_date`, `publication_link`, or `deployment_link` values into the saved WIP/capstone record.
3. **Active USC member browsing `Completed` studies vs. guest browsing on staging**: Explicit visibility scope must show University-only completed records to active USC members while restricting guests to `public_released_at IS NOT NULL AND public_released_by IS NOT NULL`, and safely return zero rows if an empty progress set is ever queried.
4. **Legacy/holdback record with `project_progress IS NULL` opened by staff**: Staff detail and review screens must show an explicit unverified/holdback label rather than disguising the record as `Work in progress`.
5. **Duplicate `Make public` retry after `updated_at` advances on the first commit**: Retrying the same release action must return the already-released record without throwing a stale-version error and without writing a second `public_released` audit row.

## File Map

- `Alexandria/vitest.config.mts` — Vite alias/plugin stubbing `server-only`, expanded test `include` globs, and `passWithNoTests: false`.
- `Alexandria/features/admin/school-admin-dashboard-service.test.ts`, `Alexandria/features/admin/school-admin-activity-service.test.ts`, `Alexandria/features/admin/school-review-adviser-search.test.ts` — Fix pre-existing mock identifier handling and `DCISM_POSTGRES_SCHEMA` env stubs (if Option A selected in Decision 1).
- `Alexandria/lib/domain/progress-policy.ts` — Milestone chronology checks (`completed_on >= proposal_approved_on`, `conference_presented_on >= proposal_approved_on`) and explicit label for `null` progress.
- `Alexandria/lib/upload/schema.ts` — Dynamic `getCurrentCalendarDate()` validation, `getFieldStepMap(publicReleaseEnabled)`, conditional validation of hidden fields, and chronology checks.
- `Alexandria/app/upload/_components/use-step-completion.ts` — Accept caller-supplied `fieldStepMap`.
- `Alexandria/components/upload/thesis-upload-wizard.tsx`, `Alexandria/app/upload/_components/steps/step-study-basics.tsx`, `Alexandria/app/upload/_components/steps/step-publication.tsx`, `Alexandria/app/upload/_components/steps/step-review.tsx` — Dynamic step map, `DatePicker` with dynamic `max`, clearing/omitting hidden fields on progress or study-type changes.
- `Alexandria/lib/services/school-thesis-browse.ts`, `Alexandria/lib/services/thesis-service.ts`, `Alexandria/app/(workspace)/home/page.tsx` — Explicit browse visibility scope (`"public_only" | "university"`), `getFilterOptions()` enabled on DCISM Postgres regardless of `publicReleaseEnabled`, unused variable cleanup.
- `Alexandria/lib/services/types.ts`, `Alexandria/components/review/types.ts`, `Alexandria/lib/services/school-thesis-detail.ts`, `Alexandria/lib/services/school-submission-service.ts`, `Alexandria/lib/services/school-review-service.ts` — Nullable `projectProgress` holdback preservation (per Decision 2), server-side clearing of stale completion/conference fields on downgrades, chronology checks, `releaseCriticalFields` adjustment (per Decision 3), `editedFields` and `selfReleased` audit metadata, and `publicationDate: string | null`.
- `Alexandria/components/ui/study-progress-label.tsx`, `Alexandria/components/layout/thesis-detail-view.tsx`, `Alexandria/app/(workspace)/school/review/page.tsx`, `Alexandria/app/submissions/[thesisId]/corrections/member-correction-client.tsx`, `Alexandria/app/(workspace)/admin/review/[id]/review-detail-client.tsx`, `Alexandria/components/review/review-audit-timeline.tsx` — Accessible `ActionTooltip`, capstone proposal badge label, moderator staging queue description, Direct Edit release-revocation warning, `"Not provided"` fallback for empty publication date, and React Hook / unused-import lint fixes.
- `Alexandria/lib/upload/schema.test.ts` (new), `Alexandria/lib/domain/study-public-release.test.ts`, `Alexandria/lib/services/school-thesis-browse.test.ts`, `Alexandria/lib/services/thesis-service.test.ts`, `Alexandria/lib/services/school-submission-service.test.ts`, `Alexandria/lib/services/school-review-service.test.ts`, `Alexandria/app/api/school/theses/[id]/file/route.test.ts` — Full regression coverage for staging, production, and form validation paths.

---

### Task 1: Vitest Runner Coverage & `server-only` Resolution (Fixes H2)

> [!TIP]
> **Decision 1 Resolved (Option A): Full workspace suite green** — Stub `server-only` in `vitest.config.mts`, widen `include` to `features/**`, `lib/**`, `app/**`, and `components/**`, set `passWithNoTests: false`, and repair the 3 pre-existing `features/admin/*.test.ts` SQL mock helpers (plus any legacy test surfaced by full inclusion) so `bun run test:run` passes across the repository.

**Files:**
- Modify: `Alexandria/vitest.config.mts:1-14`
- Modify: `Alexandria/app/api/school/theses/[id]/file/route.test.ts:1-26`
- Modify (if Option A): `Alexandria/features/admin/school-admin-dashboard-service.test.ts:26-66`
- Modify (if Option A): `Alexandria/features/admin/school-admin-activity-service.test.ts:26-66`
- Modify (if Option A): `Alexandria/features/admin/school-review-adviser-search.test.ts:31-73`

**Interfaces:**
- Produces: Working Vitest execution for all `lib/**/*.test.{ts,tsx}` and `app/**/*.test.{ts,tsx}` suites without `Failed to resolve import "server-only"`.

- [ ] **Step 1: Add a virtual `server-only` Vite plugin in `Alexandria/vitest.config.mts`, set `passWithNoTests: false`, and update `include` per Decision 1**
  Resolve `id === "server-only"` to `"\0server-only"` returning `"export {};"` so every server module imports cleanly under Vite/Vitest without adding unused runtime packages.
- [ ] **Step 2: (If Option A) Update `createMockSql` and `beforeEach` in the 3 `features/admin/school-*.test.ts` files**
  Handle `typeof firstArg === "string"` identifier calls from `sql(getSchoolTableIdentifier(...))` and call `vi.stubEnv("DCISM_POSTGRES_SCHEMA", "alexandria_scratch")` in `beforeEach` (with `vi.unstubAllEnvs()` in `afterEach`).

---

### Task 2: Dynamic Upload Step Mapping, Hidden-Field Hygiene & Milestone Chronology (Fixes H1, M1, L3)

**Files:**
- Modify: `Alexandria/lib/domain/progress-policy.ts:7-100`
- Modify: `Alexandria/lib/upload/schema.ts:1-127`
- Modify: `Alexandria/app/upload/_components/use-step-completion.ts:1-57`
- Modify: `Alexandria/components/upload/thesis-upload-wizard.tsx:85-320`
- Modify: `Alexandria/app/upload/_components/steps/step-study-basics.tsx:1-124`
- Modify: `Alexandria/app/upload/_components/steps/step-publication.tsx:1-102`
- Modify: `Alexandria/app/upload/_components/steps/step-review.tsx:1-245`
- Create: `Alexandria/lib/upload/schema.test.ts`

**Interfaces:**
- Consumes: `getCurrentCalendarDate()` and `isValidCalendarDate()` from `Alexandria/lib/upload/submission-validation.ts`.
- Produces:
  - `getFieldStepMap(publicReleaseEnabled?: boolean): Record<string, number>` in `Alexandria/lib/upload/schema.ts` (`publication_date` mapped to `2` when `publicReleaseEnabled === true`, `1` when `false`).
  - Chronology check in `getProgressRequirementErrors` (`completedOn < proposalApprovedOn` -> `"Final defense date cannot be earlier than the proposal approval date."`) and `getPublicReleaseRequirementErrors` (`proposalApprovedOn?: string | null`; rejects `completedOn` or `conferencePresentedOn` earlier than `proposalApprovedOn`).

- [ ] **Step 1: Update `getProgressRequirementErrors` and `getPublicReleaseRequirementErrors` in `Alexandria/lib/domain/progress-policy.ts`**
  Validate `completedOn >= proposalApprovedOn` (when `publicReleaseEnabled` is true and both are valid dates) and `conferencePresentedOn >= proposalApprovedOn` (when `proposalApprovedOn` is present).
- [ ] **Step 2: Refactor `Alexandria/lib/upload/schema.ts` to compute `today` dynamically, export `getFieldStepMap(publicReleaseEnabled)`, and skip hidden fields**
  Import `getCurrentCalendarDate` from `@/lib/upload/submission-validation` instead of freezing a module-load string. In `createThesisFormSchema(publicReleaseEnabled)`:
  - Validate `completed_on`, `conference_presented_on`, `publication_date`, `publication_link`, and `deployment_link` format/future/chronology rules only when `data.project_progress === "completed"` (and `conference_presented_on` only when `data.type_of_study === "thesis"`, `deployment_link` only when `data.type_of_study === "capstone"`), while relaxing raw field schemas to `z.string().optional()` + `superRefine` checks so hidden drafts never block `Work in progress` or `Capstone` submissions.
- [ ] **Step 3: Thread `getFieldStepMap(publicReleaseEnabled)` through `useStepCompletion`, `ThesisUploadWizard`, and `StepReview`, and sanitize hidden payload values**
  - Pass `fieldStepMap` into `useStepCompletion({ methods, fieldStepMap, isSupplementalStepComplete })`.
  - In `StepPublication`, replace raw `<input type="date">` controls with `DatePicker` (`max={getCurrentCalendarDate()}`), and clear `conference` / `conference_presented_on` when `publicReleaseEnabled && studyType !== "thesis"`.
  - In `StepReview`, hide the `Conference` summary row when `publicReleaseEnabled && values.type_of_study !== "thesis"`.
  - In `ThesisUploadWizard.handleConfirmSubmit`, send empty/undefined values for `completed_on`, `conference_presented_on`, `publication_date`, `publication_link`, `conference`, and `deployment_link` whenever `data.project_progress !== "completed"`, and omit `conference` / `conference_presented_on` when `publicReleaseEnabled && data.type_of_study !== "thesis"`.
- [ ] **Step 4: Create `Alexandria/lib/upload/schema.test.ts`**
  Add tests proving: (a) `getFieldStepMap(false).publication_date === 1` and `getFieldStepMap(true).publication_date === 2`, (b) `createThesisFormSchema(false)` requires `publication_date` on `completed` work, (c) `createThesisFormSchema(true)` ignores stale invalid `publication_link` / `conference_presented_on` / `completed_on` drafts when `project_progress === "in_progress"` or `type_of_study === "capstone"`, and (d) `completed_on < proposal_approved_on` is rejected.

---

### Task 3: Explicit Browse Visibility Scope & Unknown Progress Reconciliation (Fixes M3, M4, L1)

> [!TIP]
> **Decision 2 Resolved (Option A): Preserve `null` across detail, review, and own-submission DTOs** — Widen `project_progress` / `projectProgress` to `ProjectProgress | null` on `ThesisDetail`, `ReviewSubmission`, `ReviewSubmissionListItem`, and `SchoolSubmissionListItem`, and render `"Progress unverified"` in `getStudyDisplayLabel` / `StudyProgressLabel`.

**Files:**
- Modify: `Alexandria/lib/services/school-thesis-browse.ts:99-196`
- Modify: `Alexandria/lib/services/thesis-service.ts:48-195` and `396-415`
- Modify: `Alexandria/app/(workspace)/home/page.tsx:90-96`
- Modify: `Alexandria/lib/domain/progress-policy.ts:67-71`
- Modify: `Alexandria/components/ui/study-progress-label.tsx:1-21`
- Modify: `Alexandria/lib/services/types.ts:154-272`
- Modify: `Alexandria/components/review/types.ts:157-166`
- Modify: `Alexandria/lib/services/school-thesis-detail.ts:175-192`
- Modify: `Alexandria/lib/services/school-submission-service.ts:25-39` and `524-542`
- Modify: `Alexandria/lib/services/school-review-service.ts:290-310`

**Interfaces:**
- Produces:
  - `SchoolBrowseVisibilityScope = "public_only" | "university"` in `Alexandria/lib/services/school-thesis-browse.ts`.
  - `querySchoolTheses(filters: ThesisBrowseFilters, progress: ProjectProgress[], offset: number, limit: number, visibilityScope?: SchoolBrowseVisibilityScope)` and `querySchoolBrowseYears(progress: ProjectProgress[], visibilityScope?: SchoolBrowseVisibilityScope)`.
  - `getStudyDisplayLabel(progress: ProjectProgress | null | undefined, isPublic?: boolean)` returning `"Progress unverified"` when `progress == null` (instead of `"Work in progress"`).

- [ ] **Step 1: Replace `!progress.includes("in_progress")` in `Alexandria/lib/services/school-thesis-browse.ts` with explicit `visibilityScope`**
  Guard `if (progress.length === 0) return { rows: [], count: 0 }` (and `return []` in `querySchoolBrowseYears`). Apply `AND t.public_released_at IS NOT NULL AND t.public_released_by IS NOT NULL` when `publicReleaseEnabled && visibilityScope === "public_only"`.
- [ ] **Step 2: Update `Alexandria/lib/services/thesis-service.ts` (`getTheses` and `getFilterOptions`) and clean up `home/page.tsx`**
  Compute `visibilityScope` from whether `viewer` is an active USC account (`Boolean(viewer?.id && ["member", "moderator", "admin"].includes(viewer.role)) ? "university" : "public_only"`), pass it to `querySchoolTheses` and `querySchoolBrowseYears`, change `getFilterOptions()` line 400 to `if (await isSchoolThesisBrowseEnabled())`, and remove unused `const query = firstValue(parsed.q);` in `Alexandria/app/(workspace)/home/page.tsx`.
- [ ] **Step 3: Preserve `null` progress per Decision 2 and render `"Progress unverified"` in `getStudyDisplayLabel` and `StudyProgressLabel`**
  Remove `?? "in_progress"` coercions on the chosen DTOs and add a clear reconciliation tooltip (`"Academic progress has not been verified yet. Staff must set progress before approval."`) when `progress == null`.

---

### Task 4: Server Metadata Downgrade Hygiene, Release-Revocation Policy & Review/Detail UI Polish (Fixes M2, L2, L4)

> [!TIP]
> **Decision 3 Resolved (Option A): Preserve public release on optional journal edits + warn before revoking edits** — Remove `publication_date` and `publication_link` from `releaseCriticalFields`, log `editedFields` in `public_withdrawn` audit details, and show an inline warning in Admin Direct Edit whenever draft changes will withdraw `Public` access.

**Files:**
- Modify: `Alexandria/lib/services/school-submission-service.ts:245-285`
- Modify: `Alexandria/lib/services/school-review-service.ts:167-185`, `295-312`, `460-575`, `1105-1175`, and `1305-1338`
- Modify: `Alexandria/components/ui/study-progress-label.tsx:1-21`
- Modify: `Alexandria/components/layout/thesis-detail-view.tsx:100-110`
- Modify: `Alexandria/app/(workspace)/school/review/page.tsx:88-96`
- Modify: `Alexandria/app/submissions/[thesisId]/corrections/member-correction-client.tsx:138-158` and `630-690`
- Modify: `Alexandria/app/(workspace)/admin/review/[id]/review-detail-client.tsx:1-15`, `100-165`, `285-530`, `905-935`, and `1045-1115`
- Modify: `Alexandria/components/review/review-audit-timeline.tsx:1-12`

**Interfaces:**
- Consumes: Updated `getProgressRequirementErrors`, `getPublicReleaseRequirementErrors`, and Decision 2 / Decision 3 contracts.
- Produces: Consistent server-side clearing of stale completion/conference fields on downgrades, `editedFields?: ReviewFieldKey[]` on `public_withdrawn` audit details, `selfReleased: boolean` on `public_released` audit details, and zero ESLint warnings across modified review/upload files.

- [ ] **Step 1: Normalize state downgrades, chronology checks, and audit details in `school-submission-service.ts` and `school-review-service.ts`**
  - When `publicReleaseEnabled` is `true` and `project_progress === "in_progress"`, normalize `completed_on`, `conference_presented_on`, `publication_date`, `publication_link`, `conference`, and `deployment_link` to `null`; when `study_type === "capstone"`, normalize `conference` and `conference_presented_on` to `null`.
  - Pass `proposalApprovedOn: thesis.proposal_approved_on` into `getPublicReleaseRequirementErrors` inside `setSchoolPublicRelease`, record `selfReleased: thesis.submitted_by_user_id === reviewer.id` in `public_released` `change_details`, and pass `editedFieldKeys` into `recordReleaseWithdrawal` during `adminUpdateSchoolSubmissionMetadata` (updating `releaseCriticalFields` per Decision 3).
  - Map `publicationDate: thesis.publication_date ?? null` in `loadSchoolReviewBundle` instead of `?? ""`.
- [ ] **Step 2: Upgrade `StudyProgressLabel`, `ThesisDetailView`, and `SchoolReviewQueuePage` copy & accessibility**
  - Wrap the `<Info>` icon in `StudyProgressLabel` with an accessible focusable trigger using `ActionTooltip` (`components/ui/tooltip.tsx`) so keyboard and touch users can read the status description.
  - In `ThesisDetailView`, display `"Capstone 1 approved …"` when `thesis.study_type === "capstone"` and `"Thesis 1 approved …"` otherwise.
  - In `SchoolReviewQueuePage`, update the moderator subtitle when `isSchoolPublicReleaseEnabled()` is `true` to reflect that moderators also verify public release for accepted completed studies.
- [ ] **Step 3: Polish `MemberCorrectionClient`, `ReviewDetailClient`, and `ReviewAuditTimeline`**
  - In `MemberCorrectionClient`, add `max={getCurrentCalendarDate()}` on date inputs and hide/clear `completedOn`, `conferencePresentedOn`, and capstone `conference` when `publicReleaseEnabled` is active and progress is `in_progress` or study type is `capstone`.
  - In `ReviewDetailClient`, render `submission.publicationDate || "Not provided"`, apply consistent value typography to `completed_on` and `conference_presented_on`, show an inline caution banner in Direct Edit mode when `submission.publicReleased` is `true` and the draft changes a release-critical field (plus reflect withdrawal in the save toast), memoize `reviewActions` with `useMemo`, include `reviewActions` in `useCallback` dependency arrays, and remove unused imports (`Link`, `Flag`, `Trash2`).

---

### Task 5: Comprehensive Unit Test Coverage Across Staging & Production Modes (Fixes M5)

**Files:**
- Modify: `Alexandria/lib/domain/study-public-release.test.ts`
- Modify: `Alexandria/lib/services/school-thesis-browse.test.ts`
- Modify: `Alexandria/lib/services/thesis-service.test.ts`
- Modify: `Alexandria/lib/services/school-submission-service.test.ts`
- Modify: `Alexandria/lib/services/school-review-service.test.ts`

**Interfaces:**
- Consumes: All updated functions and types from Tasks 1–4.
- Produces: Complete unit test coverage across all six review areas.

- [ ] **Step 1: Expand `study-public-release.test.ts`, `school-thesis-browse.test.ts`, and `thesis-service.test.ts`**
  - Test chronology rejection (`completed_on < proposal_approved_on`, `conference_presented_on < proposal_approved_on`) and `getStudyDisplayLabel(null)` holdback output.
  - Test `querySchoolTheses` and `querySchoolBrowseYears` SQL predicates for `"public_only"` vs. `"university"` scopes in both staging (`alexandria_scratch`) and production (`alexandria_prod_db`), plus empty `progress` array handling.
  - Test `getTheses()` returning `CONFIGURATION_REQUIRED` if an unreleased completed study is returned to a guest when `publicReleaseEnabled` is `true`, and `getFilterOptions()` calling `querySchoolBrowseYears` on both staging and production school hosts.
- [ ] **Step 2: Expand `school-submission-service.test.ts` and `school-review-service.test.ts`**
  - In `school-submission-service.test.ts`, add a production (`APP_ENV="production"`, `DCISM_POSTGRES_SCHEMA="alexandria_prod_db"`) test proving `completed_on` and `conference_presented_on` are omitted from `INSERT INTO alexandria_prod_db.theses`, plus a staging WIP test proving stale completion/conference fields are stripped to `null`.
  - In `school-review-service.test.ts`, update the duplicate-release test mock so `UPDATE alexandria_scratch.theses` advances `release_version`, and add tests for: (a) `thesis` public release (missing/future `conference_presented_on`, missing `conference`, valid release), (b) moderator self-release `FORBIDDEN`, (c) missing/mismatched PDF on disk during `setSchoolPublicRelease`, (d) automatic `public_withdrawn` audit emission on `setSchoolReviewStatus`, `adminUpdateSchoolSubmissionMetadata` (critical edit revokes vs. ordinary edit preserves), and `adminReplaceSchoolSubmissionPdf`, (e) reverting `completed -> in_progress` clearing `completed_on`/`conference_presented_on`, and (f) production `alexandria_prod_db` SQL omitting all 4 release columns.
- [ ] **Step 3: Stop and present all modified files for human review (BALAI OS Rule 7)**
  Present the full list of modified and created files to the user and request explicit permission to run `bun run test:run`, `bun run lint`, `bun run typecheck`, and `bun run build`.
