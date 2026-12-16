# Protect newer edits

Two people or browser tabs can open the same thesis. If one saves first, the old form can still overwrite that work. A save should confirm it is based on the version the person opened.

Suggested branch is `codex/dcism-pilot-edit-conflicts`. Land the overlapping PDF work first.

## Patch

- Return a saved revision with the school review and correction forms. Compare it while holding the existing thesis lock, before applying a change. Reuse an existing value if it reliably changes for every edit that should invalidate the form, including a PDF replacement.
- On conflict, show a clear message and preserve the person's draft so they can compare it with the latest version. Cover admin metadata edits and owner corrections. The [approval handoff](review-approval.md) can reuse the revision check.

## Evidence after approval

- Open the same record twice. After one save, the second tab reports a conflict, preserves its draft, and leaves the first save and its audit history intact.

Start with the [school review service](../../../Alexandria/lib/services/school-review-service.ts), [owner correction form](../../../Alexandria/app/submissions/%5BthesisId%5D/corrections/member-correction-client.tsx), and [staff review form](../../../Alexandria/app/admin/review/%5Bid%5D/review-detail-client.tsx).
