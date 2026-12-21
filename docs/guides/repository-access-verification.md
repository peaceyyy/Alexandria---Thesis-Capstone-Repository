# Repository access verification

**Status:** Manual checklist. Run only after the required review and verification approvals.

Choose the environment before running the checklist. On DCISM staging, follow the [staging public-release acceptance matrix](../plans/study-public-release-plan.md#staging-acceptance-matrix) in addition to the shared discovery checks below. On production and legacy Supabase, accepted Completed records retain the prior guest-access contract until migration. See the [access policy](../decisions/repository-access-and-progress-policy.md).

## Start after code review

Use the approved release or checkout for the target environment. This checklist covers application access and discovery. See the [Supabase access audit](../reports/2026-12-01-alexandria-supabase-access-audit.md) for the separate checks on deployed grants, RPCs, and buckets.

From the `Alexandria/` app directory, launch the existing local app after review:

```powershell
bun run dev
```

Open the localhost URL printed by Next.js and go to `/home`. Use the existing dependencies and intended environment. If launch fails, paste the first error and stop; do not change dependencies or apply SQL just to clear it.

Use ordinary approved member/alumnus accounts and a separate guest/incognito window. Never paste passwords, tokens, signed URLs or storage keys into a report. If a test account or record is unavailable, mark that case unavailable. Do not seed or alter production to complete this checklist. Any fixture creation, account activation/deactivation or status changes need a separately agreed non-production setup.

Record a small reference set of existing studies: accepted Completed work, accepted WIP, an owner pending/flagged submission, and any permitted non-owner comparison. On staging include one completed but unreleased study and one Public study, when approved fixtures are available. Note their title, year, program, study type, area(s), tags and a distinctive author/abstract term. For a negative visibility check, a guest search returning nothing is meaningful only if the same known WIP record can be found by the approved member.

## 1. Guest versus University-only visibility

1. Guest: open `/home`. On staging only Public studies should appear or contribute to the total. On the prior production/legacy contract, accepted Completed studies are guest-visible. Pending, flagged, trashed and unclassified progress never join All Research.
2. Approved member: repeat. Accepted completed and accepted WIP should form one list. A member can browse across CS/IT/IS; program filtering is a research filter, not a restriction based on the viewer's program.
3. Open My Submissions separately. An owner's pending/flagged exceptions should remain there without adding those records to All Research.
4. Repeat with an existing alumnus account if available; community visibility should match the member case.

## 2. Search and filters on known WIP and completed records

Run each case on both progress types, using known reference records:

- Search a distinctive title term, then an abstract-only term, then a contributor name, then a tag-only term. Each should find the eligible reference record. Search text is a literal substring, ignoring case; punctuation must not inject another filter or expose hidden records.
- Choose an area matching a record's second stored area, not just the first. Check that a nonmatching area excludes it. Multiple selected areas mean any selected area.
- Choose a program and study type. A mismatch excludes the record. Multiple selections within either facet mean any selected value.
- Add one known tag, then a second. Both tags must be on a result; a result matching only one must disappear. Other tags and contributors on a matching card should remain intact.
- Set a year range containing the record, then one excluding it. Combine year/program/type/area/tag with a search term: all filter groups must hold together.
- Repeat a WIP-only query as a guest. It must yield no WIP card and no WIP contribution to the count. An empty guest result must not make the equivalent member query disappear.
- Use Clear search and Clear filters. They should reset the page as well as the corresponding query inputs.

The UI still has free-form tags and manual year inputs. There is no new tag-suggestion or dynamic-year dropdown to verify visually. Service-level year scope and removal of the unused suggestion export remain deferred automated/source-review cases.

## 3. Count, ordering and pages

1. With more than 20 eligible matches, page 1 should show at most 20 cards and the full matching total. Order is year descending, then ID descending for equal years; WIP is interleaved by that order.
2. Click Next/Previous. Search and filters must remain in the URL, the total must remain consistent for unchanged data, and the same record must not appear twice across pages. The displayed range should match the visible cards.
3. Change a filter while on page 2; results should restart at page 1. Try a fractional `page=1.5`; it should fall back to page 1.
4. Try a page beyond the end, such as `/home?page=9999`, preserving any query. Expect no cards, the correct scoped total, and a Previous control that returns to a valid page. A backend error must show Results unavailable, rather than claim there are zero matching studies.
5. Sign out, navigate/reload the browse page and rerun the WIP-only query. WIP cards and their contribution to totals must disappear. Repeat with an already-deactivated account only if one is available through approved setup.

If the repository has fewer than 21 suitable records, mark multi-page checks unavailable rather than creating live records. Counts are per request, not a frozen snapshot while other people edit the repository; report concurrent changes when comparing pages.

## 4. Related records and direct links

1. Open a completed record sharing tags with known WIP and completed records. Guests should see only Public recommendations on staging, or eligible accepted Completed recommendations under the prior contract. Members may additionally see accepted WIP; owner/staff detail exceptions do not add pending/flagged/unclassified records to recommendations.
2. For a meaningful ranking check, use an approved reference set with known tag overlaps. Expect at most five recommendations, greatest distinct tag overlap first, then ID descending. Merely seeing fewer than five does not prove a leak or a ranking failure.
3. Open direct detail and file paths in the guest window for known WIP and, on staging, unreleased Completed records. For DCISM use `/school/theses/<id>` and `/api/school/theses/<id>/file` (including download). For retained Supabase paths use `/theses/<id>`, `/api/theses/<id>/file`, `/api/theses/<id>/file?download=1` and `/api/theses/<id>/teaser`. No protected metadata, PDF, cover or signed redirect should be returned. The detail may show not found; asset routes may return forbidden.
4. For an approved university reader, available WIP and Completed assets should open. For a guest, Public PDF preview/download should succeed on staging. Under the prior contract, accepted Completed PDF preview/download and an available cover should open.
5. New protected asset requests after sign-out/deactivation should fail. On staging, check that withdrawal blocks new guest requests, including preview/download. For retained Supabase assets, a previously issued signed URL can remain valid for its 60-second lifetime and a public Storage URL requires backend reconciliation.

Approval-time publication/replacement checks require approved non-production records and separate setup. Use the staging acceptance matrix for the new release and withdrawal workflow. The existing Supabase media checklist expects WIP acceptance to leave the cover staged, accepted-completed work to be eligible to publish a cover, and a linked public WIP cover to trigger reconciliation before acceptance, replacement or progress downgrade.

## Report back

For each attempted case, send: guest/member/alumnus role, application URL without secrets, expected result, actual result, and a short visible error if any. Include the local branch/commit and whether another person changed the data during the check. Do not share sensitive thesis content or student account details.

Report first whether the default browse, author/tag search, area/tag combination and page count work. A PostgREST parser/operator/embedding error is useful evidence: paste the error code/message from the local terminal without credentials. Do not broaden permissions or switch to an unscoped query to make it pass.

This integration has no verification results yet. Automated verification still requires `Human review approved; run verification.` Browser/E2E automation requires separate explicit approval. Manual checks do not establish direct Data API/RPC/Storage security; finish the separate backend task before declaring access restrictions verified.
