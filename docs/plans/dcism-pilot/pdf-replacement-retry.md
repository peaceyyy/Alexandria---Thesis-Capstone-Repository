# Make PDF replacement safe to retry

A person may click retry when a PDF replacement times out. The first save may already have worked. A retry should find that result and avoid doing the same work twice.

Suggested branch is `codex/dcism-pilot-pdf-retry`. Start from the [PDF safety patch](pdf-replacement-safety.md).

## Patch

- Keep the same operation ID across retries of the same action. Store the result with the database change so the app can find it even if a later replacement has become the current PDF.
- Scope the ID to the actor, thesis, and action. Reuse the repo's submission retry pattern where it fits. If the owner sent metadata with the PDF, treat that correction as part of the same save.

## Evidence after approval

- Repeat one request after a lost response and while the first attempt is still in progress. Expect one replacement and one audit event for the operation. Replaying it after another legitimate edit must leave the newer work in place.

Start with the [school submission service](../../../Alexandria/lib/services/school-submission-service.ts), [school review service](../../../Alexandria/lib/services/school-review-service.ts), and the [school SQL change directory](../../sql/school-postgres/). Rehearse any schema change on synthetic data before applying it to the pilot database.
