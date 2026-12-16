# Keep feedback open until a field changes

The correction form sends fields even when they stayed the same. The school service can count those fields as revised and clear pending feedback. Base the feedback state on the saved change.

Suggested branch is `codex/dcism-pilot-comment-state`. Land after [edit conflict handling](review-edit-conflicts.md) because both patches touch the same save.

## Patch

- Compare the saved values with the proposed values in the existing transaction. Use the same normalized values the service writes. For lists, handle author and adviser changes, ordering, and tags according to how they are stored.
- Mark only the relevant feedback as revised. Apply the same rule to PDF feedback when a different PDF is saved. Keep the current staff review and audit rules.

## Evidence after approval

- A save with the same values leaves feedback open. Changing one field updates feedback for that field only. A new PDF updates PDF feedback, and the saved record and audit history agree.

Start with the [school review service](../../../Alexandria/lib/services/school-review-service.ts) and the [owner correction form](../../../Alexandria/app/submissions/%5BthesisId%5D/corrections/member-correction-client.tsx).
