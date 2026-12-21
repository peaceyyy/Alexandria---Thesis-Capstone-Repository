# Study progress and public release

Implementation plan for `main`, targeting Alexandria staging.

## Product decision

Use three study labels throughout the repository. `University only` describes access to accepted records for approved, signed-in USC accounts, including eligible students, alumni, and faculty. `Public` includes signed-out visitors.

See the [glossary](../glossary.md) for the shared terminology.

| Display label | Thesis | Capstone | Access after review |
| --- | --- | --- | --- |
| Work in progress | Thesis 1 proposal approved. Research and implementation continue during Thesis 2. | Capstone 1 proposal approved. Implementation continues during Capstone 2. | University only |
| Completed | Thesis 2 passed and the final manuscript completed. | Capstone 2 passed and the final study completed. | University only |
| Public | Completed work with a conference presentation verified by staff. | Completed work with deployment verified by staff. | Everyone, including guests |

Actual conference presentation is required for a thesis. A conference application or acceptance letter can support a future release request, and publication in a journal is optional. A capstone requires human verification of its deployment after the final defense. The moderator or administrator also confirms that the PDF can be made publicly available, as required by the existing repository policy.

Keep academic completion and academic presentation separate from repository review. A completed record can be accepted into the University-only collection and later released by a moderator. Pending, flagged, and trashed records continue to follow owner and staff permissions. Require an active approved profile for University-only access.

Use a shared information icon beside the study labels (or a short legend where it fits). For the upload form, present the two academic progress options and explain that staff control Public release. Suggested public-facing explanations are:

- **Work in progress** — Thesis 1 or Capstone 1 has been approved. The study is still underway.
- **Completed** — The final departmental defense has been passed. Available to approved USC accounts after review.
- **Public** — Staff have verified the study's release requirements. Available to everyone.

## Pre-implementation baseline and affected services

Before the staging change, the [repository access policy](../decisions/repository-access-and-progress-policy.md) defined Completed as publicly presented or formally published. The policy now documents both the staging public-release model and the prior production/legacy model. The shared [progress policy](../../Alexandria/lib/domain/progress-policy.ts) requires a publication date, link, conference and final PDF for Completed. [Thesis access](../../Alexandria/lib/auth/thesis-access.ts) grants guest access to every accepted Completed record. The school browse query applies the same distinction before filtering and counting. The submission and review services both derive the study year from publication date for a Completed record.

Staging uses the isolated `alexandria_scratch` schema on DCISM PostgreSQL. Under the current setup, the local frontend through the SSH tunnel and the hosted staging app use the same schema. Production has its own release and `alexandria_prod_db` schema. See the [staging deployment runbook](../guides/dcism-staging-deployment-runbook.md) and [production cutover runbook](../guides/dcism-production-cutover-runbook.md). The staging migration and deployment should be reviewed independently of the production rollout.

Relevant entry points:

| Concern | Existing code |
| --- | --- |
| Types and form validation | `lib/domain/progress-policy.ts`, `lib/services/types.ts`, `lib/upload/schema.ts` |
| Upload UI | `components/upload/thesis-upload-wizard.tsx`, `app/upload/_components/steps/step-study-basics.tsx`, `step-publication.tsx`, `step-review.tsx` |
| School persistence and transitions | `lib/services/school-submission-service.ts`, `lib/services/school-review-service.ts` |
| Read authorization | `lib/auth/thesis-access.ts`, `lib/services/thesis-service.ts`, `lib/services/school-thesis-browse.ts`, `lib/services/school-thesis-detail.ts`, `app/api/school/theses/[id]/file/route.ts` |
| Review, corrections and history | `app/(workspace)/admin/review/[id]/review-detail-client.tsx`, `app/submissions/[thesisId]/corrections/member-correction-client.tsx`, `components/review/types.ts`, `lib/review/correction-state.ts`, `lib/services/school-admin-audit-helpers.ts` |
| Display | `components/layout/theses-browser.tsx`, `components/layout/thesis-detail-view.tsx`, `app/school/submissions/page.tsx` and the shared status components |

Paths in the table are relative to the `Alexandria/` app directory. Check current callers before editing these shared modules. The project still has a legacy Supabase thesis path, so preserve its existing backend contract during the school rollout.

## Staging database change

Run the [read-only preflight](../sql/checks/school-postgres/preflight/school-postgres-public-release.sql) in the staging database before drafting executable DDL. The result establishes the current columns, relevant constraints, indexes, grants, triggers, and aggregate record state. Confirm the actual staging schema and ownership. Repository SQL describes the expected schema. Use the live output for the migration.

**Reported staging preflight:** The owner confirmed `s24103175_alexandria`, the presence of `alexandria_scratch` and the absence of `alexandria_prod_db`. All four study records are WIP with primary PDFs. The proposed columns are absent, the existing field and event constraints are validated, and the browse and writer grants match the expected scopes. No milestone backfill is needed for these records. The prepared [staging migration](../sql/school-postgres/add-scratch-public-release.sql) adds the columns, constraints, and scoped grant; use its [read-only postflight](../sql/checks/school-postgres/postflight/school-postgres-public-release.sql) after applying the migration. Application enforcement follows the reviewed code rollout.

**Reported staging postflight:** The owner applied the migration. All four new nullable columns match their expected definitions. The existing progress constraint, new release constraint, expanded audit-event constraint, and expanded review-comment field constraint are validated. The browse login can read the release columns and has no update, insert, delete or truncate access to theses. The staging writer can read, insert and update the release columns, with delete and truncate denied. Four theses remain in progress, with zero public releases and zero rows containing new release data. The schema is ready for the application implementation. The postflight establishes database structure and privileges. Real-session release and withdrawal behavior still requires the application acceptance checks below.

### Proposed model

Retain `project_progress` with `in_progress` and `completed`, and retain the existing `review_status` workflow. Add the following nullable columns to `alexandria_scratch.theses`:

| Column | Type | Purpose |
| --- | --- | --- |
| `completed_on` | `date` | Date the final departmental defense was passed. Required for new Completed studies. |
| `conference_presented_on` | `date` | Actual conference presentation date for a thesis. Required for its public release. |
| `public_released_at` | `timestamptz` | Timestamp of staff approval for public repository access. A NULL value keeps an accepted study University only. |
| `public_released_by` | `uuid` | Verified Supabase user ID of the moderator or administrator who approved release. |

The shared PostgreSQL schema already includes `conference`, `deployment_link`, `publication_date`, and `publication_link`. Keep those as research metadata. For new records, use the publication date and link for optional publication details. Require the conference name and actual presentation date when releasing a thesis. For capstones, staff verify the completed project and actual deployment. The existing deployment link can document it when available, and the reviewer records the verification in the release audit. This supports deployment verification for capstones with a restricted or unavailable public demo URL.

Derive the displayed study state from academic progress and the release approval. A school record is publicly accessible only when its review is accepted, academic progress is completed, and the recorded staff release is valid. All other accepted studies with known progress are University only. Record timestamps and reviewer IDs on the server.

### Integrity and migration

- Pair the release timestamp and actor through a check constraint. A released row requires accepted review, completed progress, a known completion date, and (for a thesis) a nonempty conference and actual presentation date. Use null-safe conditions so an unknown academic state cannot satisfy a release constraint. Enforce valid milestone dates and type-specific evidence in the server action. Require a primary final PDF before release.
- Make the new columns nullable initially. Require completed dates in new submissions and when records are updated to Completed. Existing staging rows have legacy fields that combined publication and presentation. Inspect them with aggregates and review the necessary fixtures before backfilling milestones. Leave their release timestamps NULL until an authorized staff verification. Keep existing repository years until those dates have been verified.
- Derive the repository year for new completed studies from `completed_on`. Continue using proposal approval year for work in progress. Additional conference or journal metadata should not change the year of an already completed study.
- Extend the review-comment field-key constraint for the new completion and conference-presentation fields. Extend the audit-event constraint with `public_released` and `public_withdrawn`. In each release event record the acting staff member, study type, the evidence reviewed, and the transition. Reuse the existing audit table and activity views.
- The existing read grant on the staging thesis table covers new metadata. Inspect the effective write grants and grant the minimum updates to these new columns for the scoped staging writer. Recheck that the browse login remains read-only. Pair the reviewed migration and grant scripts with a postflight.
- Prepare the migration for the staging schema owner under `docs/sql/school-postgres/`. Add focused constraints, audit enum changes and column grants in a transaction after confirming their live names and definitions. The initial migration should leave existing rows and identities intact. Approve explicit fixture edits separately.

## Implementation sequence

### 1. Domain and forms

Update the domain validation to distinguish completion requirements from public-release requirements. Completed studies require the actual completion date and final PDF. Conference and formal publication metadata can remain empty. WIP retains its Thesis 1/Capstone 1 requirements. Keep publication and deployment links optional and apply their existing URL validation when supplied.

Thread the new dates through form validation, the study wizard, submission payloads, school SQL insert/update selections, and the review and correction DTOs. Rename the Publication step to an appropriate short label such as `Presentation & publication`, with contextual fields for theses and capstones. A student can submit evidence about a conference presentation or deployment. The release approval originates from the authorized staff action.

### 2. Staff release and withdrawal

Provide an explicit `Make public` action for moderators and administrators on an accepted Completed study. The reviewer confirms the type-specific requirement, file availability and permission to share. Validate the current record in a locked transaction, set release timestamp and actor, and append the audit entry in that same transaction. Repeated requests should return the existing approved release without duplicating history. Moderators cannot self-release their own submissions; administrator self-release is currently permitted and audited with `selfReleased: true` in `change_details` pending final department policy confirmation.

Provide `Withdraw public access` for authorized staff, with the study returning to Completed and University-only access. Clear the release fields atomically with an audit entry. Changes to release-critical evidence (`study_type`, `project_progress`, `proposal_approved_on`, `completed_on`, `conference_presented_on`, `conference`, `deployment_link`, `authors`, and `advisers`), the final PDF, or review status should invalidate an existing release and require re-verification. Returning a record to pending review or trash also clears its release. Ordinary edits — including optional journal `publication_date` and `publication_link` metadata — preserve approval when release evidence and access requirements remain valid.

### 3. Authoritative visibility

Update the school browse predicates and the shared authorization helper consistently. The old progress-list query alone cannot represent guest visibility after this change. Scope the school SQL to accepted records and, for a guest, completed records with release approval. Apply the same visibility before search, tag and year filters, exact counts, sorting and pagination. Include release fields in the school's row mapping and authorization recheck.

Use that policy at the school detail and PDF route, including preview and download. Apply it to any related results, covers or other school discovery endpoints that expose thesis data. Resolve roles from the server-side active profile. Keep direct object links private and protect against cached public bytes following withdrawal. Preserve the existing legacy Supabase behavior in its own backend adapter until its own reviewed migration. Ensure the staging configuration selects the school backend and fails safely on school query errors.

### 4. Consistent status labels and navigation

Use one shared mapping for the three labels across browse cards, details, My Submissions and staff views. Show `Public` when staff have released an accepted completed study. For University-only records, display the academic progress and provide the access label or tooltip where it is useful. Use review status in staff workflow controls without overloading the progress badge. Keep holdbacks and missing legacy dates visible to staff for reconciliation.

## Staging acceptance matrix

Use a reviewed synthetic set covering each row below. Test both local tunneled staging and the campus staging URL so the same schema and policy produce matching results.

| Record or action | Guest | Active approved USC account | Review and integrity check |
| --- | --- | --- | --- |
| Accepted WIP thesis or capstone | Hidden | Visible | Proposal approval is sufficient for WIP. |
| Accepted Completed thesis awaiting conference (including accepted to an event) | Hidden | Visible | Final manuscript and completion date suffice for University-only acceptance. |
| Completed thesis with a confirmed past conference presentation and staff release | Visible | Visible | Journal URL and date may be empty. |
| Completed capstone without verified deployment | Hidden | Visible | Human verification is pending. |
| Completed capstone with verified deployment and staff release | Visible | Visible | Conference fields may be empty. |
| Pending, flagged, trashed, unknown progress | Hidden | Hidden in general browse | Existing owner/staff exceptions and admin-only trash rules apply. |
| Public release withdrawn or record returned to review | Hidden on new requests | According to accepted/review access rules | Audit records actor and transition. |

For each public and University-only case, check both the visible browse count and direct detail, preview and download links. Include search and filter results that match University-only studies, sign-out, and inactive profiles. Verify members cannot approve their own release by changing client fields. Test immediate withdrawal, incomplete evidence, duplicate release attempts and PDF replacement. Verify release fields and audit rows against the staging database under approved real sessions.

Implementation and Pass 1–3 remediation/audit fixes are complete on `main` (see [completed remediation plan](../reports/2026-12-22-study-public-release-remediation.md) and [downstream UX and security audit](../reports/2026-12-22-study-public-release-ux-audit.md)). Remaining gates are real-session staging acceptance checks against `alexandria_scratch`, confirmation of the admin self-release policy, and separate approvals for browser automation and production cutover. Coordinate the schema and application update and check that any local staging frontend uses the reviewed version before testing the new policy. Production migration and deployment have their own approval and reconciliation steps.
