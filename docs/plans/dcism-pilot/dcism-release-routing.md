# Prepare the DCISM release path

The school adapter is set up for the staging hostname and scratch tables. The earlier production runbook moves the app to DCISM while keeping thesis data and PDFs on Supabase. The pilot needs explicit settings for the new split and a clear way to pause writes.

Suggested branch is `codex/dcism-pilot-release-routing`. Design and review the settings locally. Confirm target values with IT after the break.

## Prepare locally

- Define how the pilot release selects the school backend for browse, detail, PDFs, submission, review, and staff views. Keep staging and pilot settings distinct. Use an approved proxy hostname and server settings to select the backend, with role checks controlling access.
- Document the production database and schema requirements, then line up the relevant checked-in queries, schema changes, and grants. Choose one place for thesis writes and make missing pilot settings fail visibly. Keep the previous release available for rollback with writes paused if needed.
- Include a handoff for the [old Supabase thesis paths](legacy-thesis-access.md) so the pilot has one clear source for records and files.

## Finish with IT

- Verify the exact hostname, proxy, database roles, private file root, service ownership, and recovery procedure. Record the approved values and secret locations without recording secret contents. Rehearse a pause in writes and confirm committed school data stays available for recovery.

Start with the [school backend gate](../../../Alexandria/lib/services/school-thesis-browse.ts) and the [earlier production runbook](../dcism-production-cutover-runbook.md).
