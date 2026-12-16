# DCISM pilot plan

Alexandria has a school-backed path for browsing, PDFs, submissions, and review. The next step is to make those paths safe for a small pilot and prove that DCISM can run and recover them. Supabase remains the source for sign-in, profiles, roles, and deactivation. DCISM is the single place that writes pilot thesis records, files, comments, and review history.

**Start with [Make interrupted PDF replacement safe](pdf-replacement-safety.md).** It is a focused change that can be built locally. [Patch the web framework](framework-update.md) can run in parallel on another branch and should ship first to any reachable deployment.

## During the break

| Handoff | What it fixes and when to start |
| --- | --- |
| [Patch the web framework](framework-update.md) | The current dependency versions include a known issue that can stall the app. Update the affected packages and lockfile in their own branch. Start now. |
| [Make interrupted PDF replacement safe](pdf-replacement-safety.md) | A dropped connection can make the app delete a PDF that the database just made current. Fix this for both staff and owner replacements. Start now. |
| [Make PDF replacement safe to retry](pdf-replacement-retry.md) | After an uncertain save, trying again can replace the PDF a second time. Make a retry find the original result. Start from the PDF safety change. |
| [Protect newer edits](review-edit-conflicts.md) | An older tab can overwrite newer work. Give the server a way to tell which version a person edited and keep their draft if it has changed. |
| [Keep feedback open until a field changes](review-comment-state.md) | Saving a form can mark feedback revised even when the field stayed the same. Base that decision on what was actually saved. |
| [Make approval and feedback agree](review-approval.md) | New feedback can arrive while an approval is in progress. Put the final checks and the approval in the same database transaction. |
| [Handle a sign-in service outage](auth-outage.md) | A lost connection to Supabase can look like a missing session. Give affected users a clear temporary error, preserve drafts, and keep approved public reads available when DCISM is healthy. |

**A realistic break target is the framework update and the first PDF fix.** Take on retry handling next. The review changes can follow one at a time.

## Prepare locally, finish with the department

| Handoff | What you can prepare and what needs a decision |
| --- | --- |
| [Check who can become a member](supabase-membership.md) | Map signup and member access locally. Confirm the admission rules and what Supabase enforces on the live project before using real records. |
| [Prepare the DCISM release path](dcism-release-routing.md) | Prepare explicit pilot settings locally. IT supplies and verifies the real hostname, database roles, private file directory, and service setup. |
| [Close old thesis access paths](legacy-thesis-access.md) | Map where old Supabase thesis reads and writes still exist. Confirm which ones can be closed or narrowed during cutover. |
| [Prepare the archive import](archive-import.md) | Draft a manifest and try it with harmless files. The archive inventory and publication rules determine how to import the first real cohort. |
| [Sign off before importing real theses](pre-import-signoff.md) | Give IT and the department a short list of evidence to collect for isolation, recovery, and capacity. Complete it with the exact pilot release after the break. |

## Handing a patch to an agent

- Give each agent one handoff and a clean branch. Each file includes a suggested branch name. The existing signup changes in the `main` checkout need their own review and branch before identity work is combined with them.
- The framework update and first PDF fix can run in parallel. The PDF and review patches share parts of the same service and owner form. Land the PDF changes, then the edit conflict, comment, and approval changes in order. An agent can read ahead while another owns the file. Start overlapping code work from the updated base.
- Base the approval patch on the edit-conflict and comment patches. Coordinate the outage patch with those branches if it needs to change the same form. Identity and old-routing work may also touch shared auth code, so coordinate with the signup owner.
- Hand back the changed files, the behavior being changed, and the checks waiting for review. Run verification only after `Human review approved; run verification.` Browser automation and end-to-end tests require separate approval.

## Pilot decision

Use a single DCISM PostgreSQL writer and private file storage for the first cohort. Add search indexes, shared file storage, or more app instances when measurements show a need. Before copying real files, complete the [pre-import sign-off](pre-import-signoff.md). After the import, compare the manifest with the stored records and PDFs, then release only the records the department has approved.

Related decisions and prior evidence are in the [repository access policy](../../decisions/repository-access-and-progress-policy.md), the [school review policy](../../decisions/school-review-role-and-approval-policy.md), the [Supabase access audit](../../reports/2026-12-01-alexandria-supabase-access-audit.md), and the [earlier production runbook](../dcism-production-cutover-runbook.md).
