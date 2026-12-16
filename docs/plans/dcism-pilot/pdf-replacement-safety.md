# Make interrupted PDF replacement safe

A new PDF can become the current file even if the app never hears that the database saved it. Today a database error can trigger deletion of that new file. Fix cleanup in both the admin replacement and owner correction paths.

Suggested branch is `codex/dcism-pilot-pdf-safety`. This is the first local feature patch.

## Patch

- Follow the existing initial submission flow for guidance on uncertain saves. Treat a confirmed rollback and a lost response as different outcomes.
- Delete the newly written file only when the save failed and the file is safe to remove. If the outcome stays uncertain, keep the file and log a reference for staff to reconcile later. Use the same rule for both replacement paths.
- Keep the old file usable until the replacement is confirmed. Leave historical version retention to a later department decision.

## Evidence after approval

- Cover confirmed rollback, committed replacement with a lost response, and a database that is still unreachable during cleanup. In every case the file the thesis points to remains available.

Start with the [school review service](../../../Alexandria/lib/services/school-review-service.ts) and the [initial submission service](../../../Alexandria/lib/services/school-submission-service.ts). Follow with [PDF replacement retries](pdf-replacement-retry.md).
