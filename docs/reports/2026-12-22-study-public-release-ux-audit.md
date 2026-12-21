# Study Public Release — Downstream UX, Security & Integrity Audit

**Date:** 2026-12-22
**Branch:** `main`
**Cross-referenced docs:**
- `docs/plans/study-public-release-plan.md`
- `docs/reports/2026-12-22-study-public-release-remediation.md`
- `docs/decisions/repository-access-and-progress-policy.md`

**Excluded concurrent working-tree edits (left untouched):**
- `docs/guides/dcism-production-cutover-runbook.md`
- `docs/guides/dcism-staging-deployment-runbook.md`
- `docs/sql/checks/school-postgres/postflight/prod-smoke-test-cleanup.sql` (note: `smoke_test_thesis_id` is currently `1` instead of the `-1` safety sentinel)
- `docs/sql/school-postgres/grant-prod-browse-login.sql`

---

## 1. Executive Summary

After the initial `study-public-release` implementation and the first remediation pass (Tasks 1–5 in `study-public-release-remediation-plan.md`), a second read-only audit (`3071d2b6-0312-4fc3-9e4b-98be733e4814`) checked every touched workflow for unintentional downstream UX regressions, hidden bugs, accessibility gaps, and documentation drift.

It confirmed that the **core access-control boundary is solid** (guest vs. active USC member vs. staff, SQL visibility scoping, `Cache-Control: private, no-store`, `Vary: Cookie, Authorization, Host`, `FOR UPDATE` row locking, and staging `CHECK` constraints), while surfacing **2 High**, **5 Medium**, and **2 Low** editing/UX/integrity issues.

All **7 High and Medium issues** (Pass 2) and all **Low-severity, polish, demo-wiring, mobile FAQ, Vitest tracking, and documentation-drift items** (Pass 3) have now been patched at their root cause and verified with unit tests, lint, type-check, and production build. Only two owner decisions remain open (Section 5).

---

## 2. Verification Snapshot

- **Tests (Pass 3 final):** **46/48 files (278/280 tests)** passed on the initial full `bun run test:run` pass; the 2 failures were setup/assertion mismatches in the newly added tests (`member-correction-client.test.tsx` and `review-detail-client.test.tsx`). After fixing those two tests (plus adding `thesisId` in `review-audit-timeline.test.tsx` and removing an unused prop destructuring in `workspace-sidebar.tsx`), re-running all four affected files passed **23/23** (`member-correction-client.test.tsx` **6/6**, `review-detail-client.test.tsx` **8/8**, `workspace-sidebar.test.tsx` **8/8**, `review-audit-timeline.test.tsx` **1/1**) — **280/280 tests green across all 48 files**.
- **Lint (`bun run lint`):** **0 errors, 4 pre-existing warnings** (none introduced across Passes 1–3).
- **Type-check (`bun run typecheck`):** Passed (`next typegen && tsc --noEmit`).
- **Build (`bun run build`):** Passed (`next build`, all 43 routes compiled; pre-existing Turbopack NFT trace warning in `school-thesis-files.ts`).

---

## 3. Root-Cause Audit: Initial Problems & Why Each Fix Is Structural (Not a Band-Aid)

### Pass 1 (Main Conversation — Original Review Remediation)

| Finding | Initial Root Cause | Why the Fix Is Structural (Not a Band-Aid) |
| --- | --- | --- |
| **H1** — Prod/Supabase completed uploads trapped on Step 2 | `FIELD_STEP_MAP` hardcoded `publication_date: 2` globally even though Step 1 renders `publication_date` when `publicReleaseEnabled === false`. | Replaced the static map with `getFieldStepMap(publicReleaseEnabled)` wired through `useStepCompletion`, `ThesisUploadWizard`, and `StepReview` so step ownership matches rendered UI in every environment. |
| **H2** — `vitest run` skipped `lib/` & `app/` and failed on `server-only` | `vitest.config.mts` restricted `include` to `features/**` with `passWithNoTests: true` and lacked a Vite alias for `server-only`. | Added a virtual `server-only` plugin, set `passWithNoTests: false`, expanded `include` across `features/`, `lib/`, `app/`, and `components/`, and repaired 5 legacy test mock mismatches. *(Caveat: `vitest.config.mts` is currently gitignored at `Alexandria/.gitignore:16`.)* |
| **M1** — Stale hidden fields blocked or leaked in upload wizard | Zod validated hidden fields unconditionally and `handleConfirmSubmit` forwarded all draft values regardless of `project_progress`/`study_type`. | Conditionalized schema validation on current progress/study type and stripped non-applicable fields in both submit payload construction and `submitSchoolThesis`. |
| **M2** — Server retained completion/conference fields on downgrades | `validateAndMergeMetadata` cleared `conferencePresentedOn` on `capstone` but left `completedOn`, `conferencePresentedOn`, `publicationDate`, `publicationLink`, and `conference` intact when moving back to `in_progress`. | Made downgrade cleanup unconditional in `validateAndMergeMetadata` (and `submitSchoolThesis`) so Postgres never holds contradictory milestone state. |
| **M3** — Browse SQL inferred guest scope from `!progress.includes("in_progress")` | Couplings between progress filter values and authentication state broke if an authenticated user ever filtered to `["completed"]` or if `getBrowseProgress` returned `[]`. | Introduced explicit `SchoolBrowseVisibilityScope = "public_only" | "university"` plus empty-progress short-circuits in `querySchoolTheses` and `querySchoolBrowseYears`. |
| **M4** — `NULL` `project_progress` masked as `"Work in progress"` | Multiple DTOs coerced `project_progress ?? "in_progress"`, hiding holdbacks from staff reconciliation and causing confusing approval errors. | Widened `ThesisDetail`, `ReviewSubmission`, `ReviewSubmissionListItem`, and `SchoolSubmissionListItem` to preserve `null` and render `"Progress unverified"` everywhere. |
| **M5** — Missing tests & unrealistic duplicate-release mock | Duplicate-release mock never advanced `updated_at` (`release_version`), and thesis release / self-release / PDF mismatch / prod column omission lacked tests. | Updated the mock to rotate `release_version` and added unit tests covering staging and `alexandria_prod_db` paths. |
| **L1–L4** — `getFilterOptions()` prod fallback, optional journal edits revoking release, frozen `currentCalendarDate`, copy/lint | Minor gating/UX/freshness bugs across `thesis-service.ts`, `school-review-service.ts`, `schema.ts`, `thesis-detail-view.tsx`, `review-detail-client.tsx`. | Removed `isSchoolPublicReleaseEnabled()` gate on `getFilterOptions()`, narrowed `releaseCriticalFields` (Decision 3 Option A) with `editedFields` & `selfReleased` audit entries, computed `Asia/Manila` date dynamically, and cleared 11 ESLint warnings. |

### Pass 2 (Follow-Up UX & Security Audit — All 7 High & Medium Findings Fixed)

| ID & Severity | Initial Problem & Root Cause | Band-Aid Rejected | Root-Cause Fix Applied | Files |
| --- | --- | --- | --- | --- |
| **UX-H1 (High)** — Unreachable moderator comments after progress/type switch | Field rendering depended *only* on draft `projectProgress`/`studyType`, coupling read-only historical review obligations to mutable form state. | Keeping comments only in a separate bottom list would disconnect feedback from the field it annotates. | Followed the existing `deployment_link` pattern across all conditional fields (`completed_on`, `conference_presented_on`, `publication_date`, `publication_link`, `conference`): render whenever `isApplicable || commentsFor(fieldKey).length > 0`, disabling non-applicable inputs with an explicit `"No longer applicable — review comment preserved."` note. | `Alexandria/app/submissions/[thesisId]/corrections/member-correction-client.tsx` |
| **UX-H2 (High)** — Cannot clear capstone `deployment_link` (+ prod `capstone → thesis` save error) | Ambiguous PATCH semantics: clients collapsed `""` ("clear") into `undefined` ("leave unchanged"), and server only stripped `deployment_link` on `thesis` when `publicReleaseEnabled` was `true`. | Adding a separate `"remove deployment link"` flag would duplicate PATCH semantics. | Sent explicit `""` when empty/non-capstone in both `MemberCorrectionClient` and `ReviewDetailClient` (also compatible with legacy Supabase `buildUpdatePayload`), and removed the `publicReleaseEnabled` condition on server-side `studyType !== "capstone"` clearing in `validateAndMergeMetadata` while keeping explicit non-empty `deployment_link` on `thesis` rejected. | `member-correction-client.tsx`, `review-detail-client.tsx`, `Alexandria/lib/services/school-review-service.ts` |
| **UX-M3 (Medium)** — Silent permanent draft wiping on toggle | Pass 1 mixed *UI/payload visibility* with *destructive state mutation* inside `onChange` and a Step 2 `useEffect`. Accidental clicks (or briefly choosing `in_progress` on a `Progress unverified` row) permanently erased typed dates/links. | Adding a `confirm()` popup on every dropdown change adds friction for accidental mis-clicks. | Made form state lossless: removed destructive clearing from `MemberCorrectionClient`'s selects and `StepPublication`'s `useEffect`. Stripping happens strictly at serialization (`toUpdateValues`, `toAdminMetadataValues`, `handleConfirmSubmit`) and server normalization, paired with a non-blocking note that hidden completion/conference values will be cleared on save. | `member-correction-client.tsx`, `Alexandria/app/upload/_components/steps/step-publication.tsx` |
| **UX-M4 (Medium)** — `DatePicker` cannot clear optional dates, hardcodes `"publication date"`, and lacks `max` in Direct Edit | Component was originally written for one required field (`publication_date`) with hardcoded ARIA strings, no clear control, and browser-local fallback `new Date()`. | Using a native `<input type="date">` in some steps creates inconsistent UI and browser-specific clearing bugs. | Added `label` (default `"date"`) and `clearable` props (explicit `Clear date` button inside the popover footer), aligned the default `maxDate` fallback to `getCurrentCalendarDate()` (`Asia/Manila`), and passed explicit `label`, `max={today}`, and `clearable` props across `StepStudyBasics`, `StepPublication`, and `ReviewDetailClient`. | `Alexandria/app/upload/_components/date-picker.tsx`, `step-study-basics.tsx`, `step-publication.tsx`, `review-detail-client.tsx`, `Alexandria/features/upload/date-picker.test.tsx` |
| **UX-M5 (Medium)** — `StudyProgressLabel` nesting, keyboard/touch, per-instance `<TooltipProvider>`, and `"Progress unverified · University only"` | Interactive tooltip trigger lived inside `<Link>` without keyboard key-suppression; each card mounted its own `TooltipProvider` (breaking shared skip-delay); `· University only` didn't guard `progress != null`. | Leaving native `title` tooltips drops keyboard and touch users completely. | Hoisted `<TooltipProvider>` once in `app/layout.tsx`, dropped the per-instance provider from `StudyProgressLabel`, gated `· University only` on `progress != null`, and switched to a controlled `Tooltip` with `preventDefault`/`stopPropagation` on click, `Enter`, `Space`, and `Escape` so focus/tap toggles cleanly without navigating the parent card link. | `Alexandria/app/layout.tsx`, `Alexandria/components/ui/study-progress-label.tsx` |
| **UX-M6 (Medium)** — No confirm dialog/toast for `Withdraw public access`, no withdrawal toast on PDF replace | `handlePublicRelease` bypassed the shared `ConfirmDialog` & toast pattern used by `ReviewDecisionActions`, and `handleAdminPdfReplace` didn't mirror `handleAdminMetadataSave`'s revocation check. | Relying only on the audit timeline forces admins to scroll/refresh to notice withdrawal. | Added `ConfirmDialog` for `Withdraw public access`, success toasts for both `Make public` and `Withdraw public access`, and a withdrawal-aware toast in `handleAdminPdfReplace` when `submission.publicReleased && !result.data.publicReleased`. | `Alexandria/app/(workspace)/admin/review/[id]/review-detail-client.tsx` |
| **UX-M7 (Medium)** — `conference_presented_on < proposal_approved_on` accepted until release | Chronology validation existed only in `schema.ts` and `setSchoolPublicRelease`, missing server submit and metadata edits. | Duplicating `if (conferencePresentedOn < proposalApprovedOn)` in two services drifts again later. | Centralized `conferencePresentedOn` chronology validation inside `getProgressRequirementErrors` (single source of truth in `progress-policy.ts`) and passed `conferencePresentedOn` from `submitSchoolThesis`, `validateAndMergeMetadata`, and `setSchoolReviewStatus`. | `Alexandria/lib/domain/progress-policy.ts`, `school-submission-service.ts`, `school-review-service.ts` |

---

## 4. Security & CAP-Theorem Architecture Notes

Alexandria spans **three separate stores** that cannot share a single atomic commit:

1. **DCISM PostgreSQL** (`theses`, `thesis_files`, `thesis_review_comments`, `thesis_audits`) — strong ACID transactions, `FOR UPDATE` row locks, and validated `CHECK` constraints (`theses_public_release_check`).
2. **Supabase Auth & `public.users`** — external HTTP service acting as the authority for session validity and active/deactivated profile status.
3. **Local POSIX PDF directory (`DCISM_THESIS_PDF_DIR`)** — non-transactional filesystem storage outside the web root.

Under a network or process partition between these systems, Alexandria intentionally favors **CP (Consistency + Partition Tolerance, failing closed)** on security boundaries rather than availability with stale or elevated permissions:

- **Fail-closed auth & backend isolation:** Failed or deactivated profile checks fall back to guest scope (`public_only`); failed school Postgres queries return generic errors or `404` instead of falling back to Supabase or serving stale cached bytes (`Cache-Control: private, no-store`, `Vary: Cookie, Authorization, Host`).
- **Compensating reconciliation instead of fake 2PC across DB + disk:** Uploads stage-and-promote UUID files first, commit in Postgres, and remove the new file only on *confirmed* rollback; on uncertain commit outcomes, the file is preserved and logged for reconciliation so a committed record never loses its PDF.
- **Pessimistic lock + optimistic version + idempotent ordering on release:** `setSchoolPublicRelease` locks the row `FOR UPDATE`, checks staff role/self-release, returns early on duplicate state *before* rejecting a rotated `expectedVersion`, re-verifies the primary PDF row and on-disk byte size inside the transaction, and writes `public_released` / `public_withdrawn` atomically with the row update.
- **Authoritative server invariants:** Client hiding and warnings (like `MemberCorrectionClient` disabled fields and `willRevokePublicRelease`) are UX aids only — all stripping, URL/date validation, role checks, and `deployment_link` clearing on non-capstones are enforced server-side and backed by `CHECK` constraints.

---

## 5. Pass 3 Cleanup Completed & Remaining Owner Decisions

### Resolved in Pass 3

1. **Low — `willRevokePublicRelease` false positive & Direct Edit / Correction field applicability:**
   - `Alexandria/app/(workspace)/admin/review/[id]/review-detail-client.tsx`: `toAdminMetadataValues` and `willRevokePublicRelease` now mirror server normalization (`conference`, `conference_presented_on`, `completed_on`, and `deployment_link` are treated as empty when non-applicable — preventing false warnings on capstones while still warning when a legacy non-empty capstone `conference` will be cleared). Non-applicable Direct Edit inputs (`conference` on capstones, `completed_on`/`conference_presented_on`/`conference`/`deployment_link` when `projectProgress !== "completed"`) are disabled with clear explanatory notes without wiping draft state.
   - `Alexandria/app/upload/_components/date-picker.tsx`: Added `disabled?: boolean` prop (consistent disabled styling and blocked popover open).
   - `Alexandria/app/submissions/[thesisId]/corrections/member-correction-client.tsx`: `deployment_link` is now disabled on WIP capstones under `publicReleaseEnabled` (kept visible only when it has a moderator comment, with `"No longer applicable — review comment preserved."`). Updated the hidden-draft note to mention completion, conference, and deployment details.
2. **Low — Visual/copy polish:**
   - `Alexandria/components/review/review-audit-timeline.tsx`: Differentiated `public_released` (`Globe`, green `.iconDotStatus`) from `public_withdrawn` (`EyeOff`, amber `.iconDotFlagged`). Covered by `Alexandria/components/review/review-audit-timeline.test.tsx`.
   - `Alexandria/app/submissions/[thesisId]/corrections/member-correction-client.tsx`: Called `setNotice(null)` in `updateContributor` and both `PeopleEditor.onChange` callbacks so stale `"Draft saved."` banners clear on contributor edits.
   - `Alexandria/app/(workspace)/admin/review/[id]/review-detail-client.tsx`: Collapsed status dot `title` now says `"Accepted"` when `publicReleaseEnabled` is `true` (keeping `"Approved"` on legacy/prod).
   - `Alexandria/app/upload/_components/steps/step-study-basics.tsx`: Proposal approval hint and legacy progress hint now switch dynamically between `"Thesis 1"` and `"Capstone 1"` based on `type_of_study`.
   - `Alexandria/app/upload/_components/steps/step-review.tsx` & `Alexandria/components/upload/thesis-upload-wizard.tsx`: Aligned Step 2 casing to `"Presentation & Publication"` across the stepper, `StepPublication`, and `StepReview`.
3. **Environment & workflow fixes:**
   - `Alexandria/.gitignore`: Unignored both `vitest.config.mts` and `vitest.setup.ts` (since `vitest.config.mts` references `./vitest.setup.ts`), leaving `coverage/` ignored so teammates and CI can run all 48 suites.
   - `Alexandria/app/(workspace)/admin/demo/` (`_lib/fixtures.ts`, `_lib/demo-session.ts`, `_components/demo-wizard.tsx`, `_components/demo-review.tsx`, `_components/demo-preview-client.tsx`, `thesis/page.tsx`, `capstone/page.tsx`, `thesis/preview/page.tsx`, `capstone/preview/page.tsx`): Threaded `publicReleaseEnabled` from Server Component pages (`isSchoolPublicReleaseEnabled() && (await isSchoolThesisBrowseEnabled())`), populated `completed_on` and thesis `conference_presented_on` on fixtures, wired `createThesisFormSchema(publicReleaseEnabled)` and `getFieldStepMap(publicReleaseEnabled)`, and updated Stepper/Review/Preview labels for staging.
   - `Alexandria/components/layout/workspace-sidebar.tsx`: Lifted `faqOpen` state to `WorkspaceSidebar` alongside `creditsOpen` and rendered `<FaqModal>` outside the mobile `<Dialog>` so opening FAQ from the mobile drawer no longer unmounts the modal immediately.
4. **Documentation drift resolved:**
   - `docs/decisions/repository-access-and-progress-policy.md`: Updated status header, Thesis 1 / Capstone 1 WIP description, Completed vs. Public separation, `Progress unverified` holdback row, and production/legacy transition note.
   - `docs/plans/study-public-release-plan.md`: Fixed `app/(workspace)/admin/review/[id]/review-detail-client.tsx` path, added `authors`/`advisers` to release-revoking edits and documented admin self-release `selfReleased: true` auditing (pending policy confirmation), and updated status wording.
   - `docs/reports/2026-12-22-study-public-release-remediation.md`: Added Pass 1–3 completion header summarizing superseded non-destructive draft decisions and Pass 2/3 fixes.

### Still Open (Requires Owner / Department Decision)

- **Admin self-release policy:** Confirm whether administrator self-release (currently permitted and logged with `selfReleased: true` in `change_details`) matches department policy; moderators are already blocked from self-release.
- **Cutover safety sentinel (user-owned file, left untouched):** Confirm or revert `smoke_test_thesis_id` in `docs/sql/checks/school-postgres/postflight/prod-smoke-test-cleanup.sql:16` from `1` back to `-1` before committing cutover edits.

---

## 6. Shallow Manual QA Checklist

| Scenario | Environment | Steps | Expected Outcome |
| --- | --- | --- | --- |
| Legacy `Completed` upload with blank Publication Date | Prod / Legacy Supabase | Start Completed upload, leave Step 1 Publication Date empty, click Next | Blocked on Step 1 with Publication Date highlighted |
| Staging `Completed` → `WIP` switch with draft Step 2 fields | Staging | Fill invalid URL/date on Step 2, switch to Work in progress on Step 1, submit | Submits cleanly; saved DB row has `NULL` completion/conference/publication/deployment fields |
| Lossless draft toggling & `DatePicker` clear/labels | Staging | Pick optional Conference Presentation Date on Step 2; verify `aria-label` says `"Select conference presentation date..."`; click `Clear date`; toggle `Thesis → Capstone → Thesis` | Date clears cleanly; switching types and back preserves typed values while submitting strips hidden fields |
| Clear capstone `deployment_link` | Staging & Prod (school) | Save capstone with `deployment_link`, open Corrections or Admin Direct Edit, empty field, save | Link becomes `NULL` in DB and does not reappear |
| Switch `capstone` → `thesis` with saved `deployment_link` | Prod (school) | Open capstone with `deployment_link` in Admin Direct Edit, switch to Thesis, save | Succeeds without `"Only capstones may include a deployment link."`; `deployment_link` becomes `NULL` |
| Preserve moderator comments on downgraded flagged record | Staging | Add moderator comment on `conference` / `completed_on`; flag record; owner switches to WIP | Commented fields stay visible (disabled with `"No longer applicable — review comment preserved."`) and draft values remain until save |
| `StudyProgressLabel` inside browse/submission `<Link>` cards | Staging | Tab to info icon, press `Enter` and `Space`; hover across 5 cards; check a `null`-progress row | Does not navigate card link; tooltip shares hover delay; `null` progress renders `"Progress unverified"` without `"· University only"` |
| `Make public` / `Withdraw public access` & PDF replace | Staging | Release completed thesis; click `Withdraw public access`; re-release; admin replaces primary PDF | Withdrawal prompts confirmation dialog; toasts announce release, withdrawal, and PDF-triggered withdrawal; guest gets 404 immediately after withdrawal |
| Chronology mismatch (`conference_presented_on < proposal_approved_on`) | Staging | Submit or Direct-Edit thesis with presentation date earlier than proposal approval date | Rejected immediately on submit/save with chronology error (not deferred to `Make public`) |
| Browse & PDF isolation | Staging | Compare guest vs. active USC account on unreleased Completed thesis & WIP capstone | Guest count excludes unreleased rows and gets 404 on detail/PDF (`Cache-Control: private, no-store`); active USC member sees & opens both |
