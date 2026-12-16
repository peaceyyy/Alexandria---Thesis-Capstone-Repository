# Make approval and feedback agree

The app checks pending feedback before it begins saving approval. A new comment can arrive in that gap, or the thesis can change after the reviewer opened it. Check the latest state as part of the approval itself.

Suggested branch is `codex/dcism-pilot-review-approval`. Start from the [edit conflict](review-edit-conflicts.md) and [comment state](review-comment-state.md) patches.

## Patch

- Use the existing thesis lock to check the revision, open feedback, required metadata, and PDF before approval. Commit the approved status and its audit event together. Apply the rule to every school approval entry point.
- Keep comment creation under the same thesis lock so approval and a new comment have a clear order. If the review has moved on, ask the reviewer to reload and confirm the current record.

## Evidence after approval

- If a blocking comment is saved first, approval is rejected. If approval is saved first, the comment action follows the rules for an accepted thesis. An approval from an old page leaves the current record in review.

Start with the [school review service](../../../Alexandria/lib/services/school-review-service.ts), [staff review form](../../../Alexandria/app/admin/review/%5Bid%5D/review-detail-client.tsx), and [school review policy](../../decisions/school-review-role-and-approval-policy.md).
