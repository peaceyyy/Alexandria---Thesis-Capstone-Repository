# DCISM pilot plan

Alexandria has a school-backed path for browsing, PDFs, submissions, and review. The next step is to make those paths safe for a small pilot and prove that DCISM can run and recover them. Supabase remains the source for sign-in, profiles, roles, and deactivation. DCISM is the single place that writes pilot thesis records, files, comments, and review history.

**Original starting sequence (2026-12-17):** Start with [Make interrupted PDF replacement safe](#make-interrupted-pdf-replacement-safe). It is a focused change that can be built locally. [Patch the web framework](#patch-the-web-framework) can run in parallel on another branch and should ship first to any reachable deployment.

## Reliability work

| Handoff | What it fixes and when to start |
| --- | --- |
| [Patch the web framework](#patch-the-web-framework) | The current dependency versions include a known issue that can stall the app. Update the affected packages and lockfile in their own branch. Start now. |
| [Make interrupted PDF replacement safe](#make-interrupted-pdf-replacement-safe) | A dropped connection can make the app delete a PDF that the database just made current. Fix this for both staff and owner replacements. Start now. |
| [Make PDF replacement safe to retry](#make-pdf-replacement-safe-to-retry) | After an uncertain save, trying again can replace the PDF a second time. Make a retry find the original result. Start from the PDF safety change. |
| [Protect newer edits](#protect-newer-edits) | An older tab can overwrite newer work. Give the server a way to tell which version a person edited and keep their draft if it has changed. |
| [Keep feedback open until a field changes](#keep-feedback-open-until-a-field-changes) | Saving a form can mark feedback revised even when the field stayed the same. Base that decision on what was actually saved. |
| [Make approval and feedback agree](#make-approval-and-feedback-agree) | New feedback can arrive while an approval is in progress. Put the final checks and the approval in the same database transaction. |
| [Handle a sign-in service outage](#handle-a-sign-in-service-outage) | A lost connection to Supabase can look like a missing session. Give affected users a clear temporary error, preserve drafts, and keep approved public reads available when DCISM is healthy. |

The original initial target was the framework update and first PDF fix. Take on retry handling next. The review changes can follow one at a time.

## Prepare locally, finish with the department

| Handoff | What you can prepare and what needs a decision |
| --- | --- |
| [Check who can become a member](#check-who-can-become-a-member) | Map signup and member access locally. Confirm the admission rules and what Supabase enforces on the live project before using real records. |
| [Prepare the DCISM release path](#prepare-the-dcism-release-path) | Prepare explicit pilot settings locally. IT supplies and verifies the real hostname, database roles, private file directory, and service setup. |
| [Close old thesis access paths](#close-old-thesis-access-paths) | Map where old Supabase thesis reads and writes still exist. Confirm which ones can be closed or narrowed during cutover. |
| [Prepare the archive import](#prepare-the-archive-import) | Draft a manifest and try it with harmless files. The archive inventory and publication rules determine how to import the first real cohort. |
| [Sign off before importing real theses](#sign-off-before-importing-real-theses) | Give IT and the department a short list of evidence to collect for isolation, recovery, and capacity. Complete it with the exact pilot release after the break. |

## Handing a patch to an agent

- Give each agent one handoff and a clean branch. Each work section includes a suggested branch name. The existing signup changes in the `main` checkout need their own review and branch before identity work is combined with them.
- The framework update and first PDF fix can run in parallel. The PDF and review patches share parts of the same service and owner form. Land the PDF changes, then the edit conflict, comment, and approval changes in order. An agent can read ahead while another owns the file. Start overlapping code work from the updated base.
- Base the approval patch on the edit-conflict and comment patches. Coordinate the outage patch with those branches if it needs to change the same form. Identity and old-routing work may also touch shared auth code, so coordinate with the signup owner.
- Hand back the changed files, the behavior being changed, and the checks waiting for review. Run verification only after `Human review approved; run verification.` Browser automation and end-to-end tests require separate approval.

## Pilot decision

Use a single DCISM PostgreSQL writer and private file storage for the first cohort. Add search indexes, shared file storage, or more app instances when measurements show a need. Before copying real files, complete the [pre-import sign-off](#sign-off-before-importing-real-theses). After the import, compare the manifest with the stored records and PDFs, then release only the records the department has approved.

Related decisions and prior evidence are in the [repository access policy](../decisions/repository-access-and-progress-policy.md), the [school review policy](../decisions/school-review-role-and-approval-policy.md), the [Supabase access audit](../reports/2026-12-01-alexandria-supabase-access-audit.md), and the [production cutover runbook](../guides/dcism-production-cutover-runbook.md).

---

## Patch the web framework

The app uses a Next.js version affected by a Server Actions issue that can stall the process. The lockfile also contains an image-processing dependency flagged by Vercel for some Linux setups. Upgrade the affected versions in a focused patch.

Suggested branch is `codex/dcism-pilot-framework-update`. This can start locally in parallel with PDF work.

### Patch

- Pick a supported stable Next.js release that contains the relevant fixes when this patch is prepared. Align `eslint-config-next` and any required peer dependencies, and update `bun.lock` using the repo's Bun workflow. Record the selected versions for review.
- Review the resolved image-processing dependency against the advisory. Keep package changes tied to the upgrade.

### Evidence after approval

- Confirm the release can be installed from the lockfile and built. Check sign-in, a simple form action, and streamed PDF delivery on the same patched release that will run behind the DCISM proxy.

Start with the [app package](../../Alexandria/package.json), [lockfile](../../Alexandria/bun.lock), [Server Actions advisory](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r), and [image-processing advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw).

---

## Make interrupted PDF replacement safe

A new PDF can become the current file even if the app never hears that the database saved it. Today a database error can trigger deletion of that new file. Fix cleanup in both the admin replacement and owner correction paths.

Suggested branch is `codex/dcism-pilot-pdf-safety`. This is the first local feature patch.

### Patch

- Follow the existing initial submission flow for guidance on uncertain saves. Treat a confirmed rollback and a lost response as different outcomes.
- Delete the newly written file only when the save failed and the file is safe to remove. If the outcome stays uncertain, keep the file and log a reference for staff to reconcile later. Use the same rule for both replacement paths.
- Keep the old file usable until the replacement is confirmed. Leave historical version retention to a later department decision.

### Evidence after approval

- Cover confirmed rollback, committed replacement with a lost response, and a database that is still unreachable during cleanup. In every case the file the thesis points to remains available.

Start with the [school review service](../../Alexandria/lib/services/school-review-service.ts) and the [initial submission service](../../Alexandria/lib/services/school-submission-service.ts). Follow with [PDF replacement retries](#make-pdf-replacement-safe-to-retry).

---

## Make PDF replacement safe to retry

A person may click retry when a PDF replacement times out. The first save may already have worked. A retry should find that result and avoid doing the same work twice.

Suggested branch is `codex/dcism-pilot-pdf-retry`. Start from the [PDF safety patch](#make-interrupted-pdf-replacement-safe).

### Patch

- Keep the same operation ID across retries of the same action. Store the result with the database change so the app can find it even if a later replacement has become the current PDF.
- Scope the ID to the actor, thesis, and action. Reuse the repo's submission retry pattern where it fits. If the owner sent metadata with the PDF, treat that correction as part of the same save.

### Evidence after approval

- Repeat one request after a lost response and while the first attempt is still in progress. Expect one replacement and one audit event for the operation. Replaying it after another legitimate edit must leave the newer work in place.

Start with the [school submission service](../../Alexandria/lib/services/school-submission-service.ts), [school review service](../../Alexandria/lib/services/school-review-service.ts), and the [school SQL change directory](../sql/school-postgres). Rehearse any schema change on synthetic data before applying it to the pilot database.

---

## Protect newer edits

Two people or browser tabs can open the same thesis. If one saves first, the old form can still overwrite that work. A save should confirm it is based on the version the person opened.

Suggested branch is `codex/dcism-pilot-edit-conflicts`. Land the overlapping PDF work first.

### Patch

- Return a saved revision with the school review and correction forms. Compare it while holding the existing thesis lock, before applying a change. Reuse an existing value if it reliably changes for every edit that should invalidate the form, including a PDF replacement.
- On conflict, show a clear message and preserve the person's draft so they can compare it with the latest version. Cover admin metadata edits and owner corrections. The [approval handoff](#make-approval-and-feedback-agree) can reuse the revision check.

### Evidence after approval

- Open the same record twice. After one save, the second tab reports a conflict, preserves its draft, and leaves the first save and its audit history intact.

Start with the [school review service](../../Alexandria/lib/services/school-review-service.ts), [owner correction form](../../Alexandria/app/submissions/%5BthesisId%5D/corrections/member-correction-client.tsx), and [staff review form](../../Alexandria/app/%28workspace%29/admin/review/%5Bid%5D/review-detail-client.tsx).

---

## Keep feedback open until a field changes

The correction form sends fields even when they stayed the same. The school service can count those fields as revised and clear pending feedback. Base the feedback state on the saved change.

Suggested branch is `codex/dcism-pilot-comment-state`. Land after [edit conflict handling](#protect-newer-edits) because both patches touch the same save.

### Patch

- Compare the saved values with the proposed values in the existing transaction. Use the same normalized values the service writes. For lists, handle author and adviser changes, ordering, and tags according to how they are stored.
- Mark only the relevant feedback as revised. Apply the same rule to PDF feedback when a different PDF is saved. Keep the current staff review and audit rules.

### Evidence after approval

- A save with the same values leaves feedback open. Changing one field updates feedback for that field only. A new PDF updates PDF feedback, and the saved record and audit history agree.

Start with the [school review service](../../Alexandria/lib/services/school-review-service.ts) and the [owner correction form](../../Alexandria/app/submissions/%5BthesisId%5D/corrections/member-correction-client.tsx).

---

## Make approval and feedback agree

The app checks pending feedback before it begins saving approval. A new comment can arrive in that gap, or the thesis can change after the reviewer opened it. Check the latest state as part of the approval itself.

Suggested branch is `codex/dcism-pilot-review-approval`. Start from the [edit conflict](#protect-newer-edits) and [comment state](#keep-feedback-open-until-a-field-changes) patches.

### Patch

- Use the existing thesis lock to check the revision, open feedback, required metadata, and PDF before approval. Commit the approved status and its audit event together. Apply the rule to every school approval entry point.
- Keep comment creation under the same thesis lock so approval and a new comment have a clear order. If the review has moved on, ask the reviewer to reload and confirm the current record.

### Evidence after approval

- If a blocking comment is saved first, approval is rejected. If approval is saved first, the comment action follows the rules for an accepted thesis. An approval from an old page leaves the current record in review.

Start with the [school review service](../../Alexandria/lib/services/school-review-service.ts), [staff review form](../../Alexandria/app/admin/review/%5Bid%5D/review-detail-client.tsx), and [school review policy](../decisions/school-review-role-and-approval-policy.md).

---

## Handle a sign-in service outage

The app checks Supabase for current access. When that service cannot be reached, a signed-in person can appear to be a guest. A temporary outage should give them a clear message and a way to keep their work.

Suggested branch is `codex/dcism-pilot-auth-outage`. Develop locally with simulated service failures. Coordinate any changes to the correction form with the edit-conflict branch.

### Patch

- Distinguish a missing session, a denied account, and a temporary service failure in the server checks. When current access cannot be verified, deny protected reads and writes and keep unsaved edits in the current form.
- Keep approved public records readable when DCISM is healthy. Apply the public visibility policy to that path, even when the sign-in check times out. Keep waiting times bounded so a slow sign-in check cannot stall every public request.

### Evidence after approval

- Simulate Supabase becoming unreachable. A Public record remains readable, a University-only record stays restricted, and a failed review save preserves the draft. A DCISM database failure reports service trouble and leaves writes paused.

Start with the [auth service](../../Alexandria/lib/services/auth-service.ts), [session refresh](../../Alexandria/lib/supabase/proxy.ts), and [thesis access policy](../../Alexandria/lib/auth/thesis-access.ts). Confirm the behavior through the proxy in the pilot rehearsal.

---

## Check who can become a member

The signup form checks for a USC email address. The checked-in Supabase trigger creates a member profile when Auth creates a user. Confirm that the live admission rules protect member access even when signup happens outside the app form.

Suggested branch is `codex/dcism-pilot-membership` if a policy or code change is needed. Start with a local review and coordinate with the existing signup work before editing shared auth files.

### Prepare locally

- Trace signup, email confirmation, profile creation, role changes, and deactivation. Identify where a new account gains member access and where the approved roster rule could be enforced.
- Prepare a narrow policy change with a clear place to enforce admission in Supabase, if needed. Include the treatment of existing accounts and staff-issued accounts in the review.

### Finish with the department

- Confirm the approved roster and existing exceptions. Verify the actual Auth settings, trigger or hook, and grants with the project owner.
- Use approved test accounts to show that an eligible person can join and an unapproved, unverified, or deactivated person cannot gain protected access.

Start with the [auth service](../../Alexandria/lib/services/auth-service.ts), [checked-in profile trigger](../sql/changes/admin-dashboard-backend.sql), and [repository access policy](../decisions/repository-access-and-progress-policy.md).

---

## Prepare the DCISM release path

The school adapter began with the staging hostname and scratch tables. The current production runbook uses isolated DCISM PostgreSQL and private PDF storage. The remaining work is to review release settings and demonstrate safe operational recovery.

Suggested branch is `codex/dcism-pilot-release-routing`. Design and review the settings locally. Confirm target values with IT after the break.

### Prepare locally

- Define how the pilot release selects the school backend for browse, detail, PDFs, submission, review, and staff views. Keep staging and pilot settings distinct. Use an approved proxy hostname and server settings to select the backend, with role checks controlling access.
- Document the production database and schema requirements, then line up the relevant checked-in queries, schema changes, and grants. Choose one place for thesis writes and make missing pilot settings fail visibly. Keep the previous release available for rollback with writes paused if needed.
- Include a handoff for the [old Supabase thesis paths](#close-old-thesis-access-paths) so the pilot has one clear source for records and files.

### Finish with IT

- Verify the exact hostname, proxy, database roles, private file root, service ownership, and recovery procedure. Record the approved values and secret locations without recording secret contents. Rehearse a pause in writes and confirm committed school data stays available for recovery.

Start with the [school backend gate](../../Alexandria/lib/services/school-thesis-browse.ts) and the [production cutover runbook](../guides/dcism-production-cutover-runbook.md).

---

## Close old thesis access paths

The December 1 audit found Supabase guest access rules that could expose metadata about accepted work in progress if those records exist there. Old pages, database APIs, and file links can keep working after the new site opens. Review those paths before relying on the pilot's access rules.

Suggested branch is `codex/dcism-pilot-legacy-access` if app routing or SQL changes are needed. Prepare the inventory locally and confirm live behavior with the Supabase project owner.

### Prepare locally

- Map the older app routes, table access, database functions, and file buckets. Record each thesis path that still has a caller, including any rollback path. Preserve the Supabase Auth and profile access the app uses.
- Draft the narrow changes needed to close unused thesis paths or give retained paths the same access rules as DCISM. Check for old write paths so there is one active thesis writer after cutover.

### Finish at cutover

- Recheck current grants, row policies, database functions, and bucket settings. Using approved fixtures and accounts, show that guest requests cannot reveal restricted metadata or files through any retained path. Confirm that intended public reads and sign-in still work.

Start with the [December 1 access audit](../reports/2026-12-01-alexandria-supabase-access-audit.md) and the [repository access policy](../decisions/repository-access-and-progress-policy.md).

---

## Prepare the archive import

The upload form takes one PDF at a time and has a 10 MiB limit. The historical archive needs a staff process that can stop and resume while keeping track of every file. The archive inventory should guide how much tooling the department needs.

Suggested branch is `codex/dcism-pilot-archive-import` once the import contract is agreed. During the break, start with a small manifest and harmless sample files.

### Prepare locally

- Give each record a stable source ID. Record its PDF size and checksum, assigned visibility, and any missing metadata. Use a private holding area for files before validation and approval. Keep exceptions visible for staff to resolve.
- Sketch a repeatable staff import, then choose the simplest tool that can resume safely. Reuse the PDF storage rules and private file locations. Keep historical file sizes as an input to that decision.

### Finish with the department

- Get archive counts, total size, largest files, and publication decisions. Run a representative synthetic batch before copying real files. A rerun must create no duplicates and report any missing or changed files.
- After [pre-import sign-off](#sign-off-before-importing-real-theses), import one approved cohort with restricted visibility. Match database rows and PDF checksums to the manifest. Release records only once the department approves their visibility.

Start with the [PDF workflow plan](../reports/2026-12-06-school-postgres-thesis-pdf-and-submission-plan.md) and the [media transfer policy](../decisions/repository-access-and-progress-policy.md).

---

## Sign off before importing real theses

Local work can prove how Alexandria is supposed to behave. The real pilot also depends on who can access the DCISM host, whether it can recover, and which theses the department can publish. You, IT, and the department each have a part of that decision.

Use this handoff for the pilot sign-off after the break. It can be shared with IT as a checklist for the exact reviewed release and harmless test data.

| Owner | Evidence to record before real files are copied |
| --- | --- |
| IT administrator | A department-owned account runs the service. Ordinary student shell and database accounts cannot read service secrets, private PDFs, the thesis database, or backups. The app listener, HTTPS proxy, private storage, and scoped database credentials match the release plan. Confirm rotation of any previously shared staging credentials. |
| IT administrator | Demonstrate service recovery after a crash and confirm the reboot procedure. Restore PostgreSQL and its matching PDFs to an isolated location. Compare checksums and record observed recovery time and potential data loss against targets agreed with the department. |
| You and IT | Record the release commit and exercise access with approved guest, member, owner, moderator, admin, and deactivated-user cases. Check current and retained legacy file paths. Rehearse an overlapping edit, approval during new feedback, and an interrupted PDF replacement. |
| You and IT | Use representative synthetic records to measure browse and search latency, concurrent PDF downloads, and storage use. Verify space for the archive, temporary work, and retention. Test that a batch can be resumed safely. Choose performance changes based on the measured bottleneck. |
| Department | Approve the cohort, who can join the pilot, and which records can become public. Assign a person who can pause publication or writes if something goes wrong. |

Once each item has an owner and evidence, copy only the approved cohort. Reconcile the rows and PDF checksums before release. If the pilot has an access or file integrity problem, pause publication and writes and keep the records and audit history available for recovery.

Use the [pilot release handoff](#prepare-the-dcism-release-path) and the [archive import handoff](#prepare-the-archive-import) as inputs. The verification approval in the [overview](#dcism-pilot-plan) also applies to this rehearsal.
