# Repository Access Restrictions: Implementation Plan

Date: 2026-10-29

Status: Slices 1-3 application changes implemented; awaiting human review. Tests and live backend checks remain deferred. Backend/account alignment and verification are not complete.

## Worktree lock

- Worktree: `C:/Users/Peace/Documents/vscode/Personal Projects/Alexandria-repository-progress`
- Branch: `codex/repository-progress-alignment`
- Inspected HEAD: `c2c27cde` (`merge: resolve conflicts with main`). Conflict reconciliation is complete.
- Plan: `docs/project_specification.md` in this worktree.
- The original `Alexandria - DCISM Thesis Repository` folder is a separate `main` checkout. These folders are siblings. Do not edit that checkout for this work.
- Before implementation, recheck branch, HEAD, and dirty files. Preserve existing `.gitignore`, `AGENTS.md`, and `CLAUDE.md` changes. No automatic commit, push, merge, or deployment.

## Scope and ownership

| Item | Owner / timing |
| --- | --- |
| 1. Shared server-side access rule | This conversation |
| 2. Detail/PDF/cover direct-link protection | This conversation |
| 3. Visibility-aware search, filters, counts and related discovery | This conversation |
| 4. Deployed Supabase RLS, grants, RPCs and bucket settings | User-led separate conversation; instructions below |
| 5. Regression test authoring and execution | After implementation and required backend alignment |
| Email ownership verification / roster admission | Separate email-verification conversation |

This request authorizes the planning document. Implement application code after plan review. Keep existing Next.js/Supabase architecture. Defer visual/copy polish, broad review redesign, cleanup, new media, new roles, roster import, saved drafts, hosting and deployment.

## Confirmed access rules

An active Alexandria community account represents an admitted DCISM student or alumnus. Admission checks the trusted roster and verifies email ownership in the separate account task. This task consumes the trusted active principal; it does not add an outsider account category or perform a roster lookup on every browse request.

| Record | Guest | Active community account |
| --- | --- | --- |
| Accepted + completed | Browse, detail, PDF preview/download | Same |
| Accepted + WIP | No access | Browse, detail, available PDF/cover |
| Pending / flagged | No general repository access | Owner/staff exceptions only |
| Trashed | No general repository access | Existing staff role exceptions only |
| Null / unknown progress | No general repository access | No general repository access; explicit owner/staff exceptions only |

Deactivated/missing profiles have no community grant. Students and alumni share community research access across CS/IT/IS; the research program filter is not an account-eligibility test. Staff roles retain their existing boundaries.

## Slice 1 - One server-side access rule

Implementation handoff (unverified):

- Added server-only `Alexandria/lib/auth/thesis-access.ts`. One read policy distinguishes general browsing, detail access, PDF preview/download and cover preview; it grants no mutation permissions.
- `getThesisById` resolves its own active server principal. Removed the `viewerId` argument and updated the thesis-detail page caller.
- Public/WIP card services and existing PDF/cover routes consume the shared policy. Card query types/selects now include the progress/status fields used by that policy.
- Owner/staff exceptions do not add pending/unclassified records to general browsing. Ordinary owners retain pending/flagged PDF preview without gaining downloads. Trashed records remain admin-only; null/unknown progress grants no general repository visibility.
- Detail DTO file actions reflect the actual preview/download grants. The cover route now checks progress through the shared policy rather than acceptance alone.
- Delivery/privacy hardening and WIP media-publication safeguards were subsequently implemented in slice 2; discovery changes were implemented in slice 3. Existing public Storage URLs are not revoked by these application changes. Backend alignment remains separate.
- No signup/Auth-service, SQL, Storage, test or dependency files changed by this slice. The pre-existing lockfile and other unrelated worktree changes were preserved.

Primary files: `Alexandria/lib/services/thesis-service.ts`, affected callers, existing auth guards; small shared policy helper only if useful.

1. Resolve identity from the authenticated server request and active profile. Remove authorization dependence on caller-supplied `viewerId`; update all consumers.
2. Share the visibility rule across browse, detail and asset requests. Reuse `getCurrentUser` / `requireSession`; coordinate any account-service contract with the email task.
3. Keep owner and staff exceptions operation-specific. Owner preview must not automatically grant download, edit, trash or admin rights.
4. Deny private access on unresolved identity or unknown progress. Avoid shared caching of personalized responses.

Review outcome: readers receive the same visibility decision across entry points. No signup or roster changes here.

## Slice 2 - Protect direct URLs and existing media

Implementation handoff (unverified):

- PDF/cover routes resolve the active principal and shared record policy before looking up private asset metadata. Denied requests cannot distinguish whether a protected PDF/cover exists. All explicit error responses and redirects use `private, no-store` and vary by Cookie/Authorization. Signed URLs retain the existing 60-second lifetime.
- Detail cover DTOs now expose a same-origin `preview_path`, consumed by the detail page, rather than a provider public URL. Authorized WIP viewers can preview staged covers through the existing route. Protected records never fall back to the public bucket. PDF availability now requires a primary PDF MIME type.
- WIP acceptance uses the existing status RPC without promoting a cover. Completed acceptance and accepted-completed admin replacement retain publication. The storage-copy helper also re-reads persisted progress and rejects WIP/missing/unknown progress before copying.
- New staged cover uploads use `cacheControl: "0"` rather than a year-long immutable cache lifetime. This does not change metadata on existing objects or revoke already issued URLs.
- Acceptance of WIP with a linked public cover, admin replacement of such covers, and admin progress changes to WIP with a linked public cover return a reconciliation error before their mutations. No existing public WIP objects were moved/deleted in this conversation. Existing completed-cover replacement cleanup behavior remains in the code.
- User approved the narrow adjacent loader fix: select `project_progress` and `proposal_approved_on`, which its mapper and acceptance validation already consume. The separate correction-validation finding remains deferred.
- Backend handoff: inspect linked and orphaned public WIP copies, existing object cache metadata, direct Storage access, and atomic progress/publication enforcement in RPCs. An application read followed by a Storage copy is not atomic with a concurrent progress change; the backend task must address that boundary. Local SQL was read only as a contract reference, not evidence of deployed behavior.
- No test authoring/execution, lint, type checks, builds, browser checks or live Supabase/Storage operations. Bun/Docker and other pre-existing changes were left untouched. No commit/push/pull was performed.

Primary files: `Alexandria/app/theses/[thesisId]/page.tsx`, `Alexandria/app/api/theses/[id]/file/route.ts`, `Alexandria/app/api/theses/[id]/teaser/route.ts`; existing media publication/URL code only where it exposes WIP.

1. Authorize before returning protected metadata, issuing a signed URL, redirecting or rendering an accessible asset URL.
2. Preserve public completed-accepted PDF preview/download. Reject guest WIP detail/PDF/cover requests even when the URL is known.
3. Fix the existing teaser route, which currently grants access based only on acceptance. Prevent application code from promoting WIP assets into public storage.
4. Keep private storage keys out of frontend DTOs and preserve private/no-store asset delivery.
5. Retain the existing short signed-URL lifetime (currently 60 seconds). New requests must reject signed-out/deactivated users; issued URLs may work until expiry.
6. Report already-public WIP assets or bucket-policy gaps to the backend task. Do not move/delete Storage objects here. Application-only changes cannot revoke an existing public URL.

Review outcome: copied routes cannot bypass application authorization. Full protection remains pending backend confirmation where bucket permissions are involved.

## Slice 3 - Visibility-aware browsing and filtering

Implementation handoff (unverified):

- `getTheses` now resolves the active principal and queries one accepted-record dataset. The permitted progress values are derived from the shared read policy and applied in the database query before filtering, exact count, ordering and range. No separate unlimited WIP list is appended.
- Both progress types use literal, case-insensitive substring search across title, abstract, contributor names and tags. Research areas match complete canonical CSV tokens, including surrounding whitespace. Programs/study types/areas allow any selected value; selected tags require all distinct nonempty tags. Tag selection is bounded at 20; page size is bounded at 100.
- Uses the existing tables/foreign-key embeddings, separate search/required-tag aliases, exact PostgREST counts, and a stable `year DESC, id DESC` order. No RPC was invented or changed, and no schema/grants were changed. The previous `search_public_theses` call and separate `getCommunityWorkInProgress` service are removed from this application path.
- Home now passes the URL page to a single query with a page size of 20. The existing browser displays the scoped total and Previous/Next controls, preserves filters during paging, and distinguishes load failures from empty search results. Fractional page inputs fall back to page 1. An out-of-range page retains its scoped total and a route back to a valid page.
- Related candidates are joined to eligible theses before collecting tag overlap, ranking and selecting five. Ties use ID descending. Candidate tag rows are read in batches rather than silently taking the first 50. A failed optional related query returns no recommendations, not a partially ranked set.
- Dynamic year options use the same viewer scope and read batches to avoid treating the API row limit as the complete dataset. The current UI still uses manual year-range inputs; this change secures the existing service rather than adding a year-dropdown feature.
- Removed the unused `getTagSuggestions` application export. The free-form tag control is unchanged. The existing database `get_tag_suggestions` and `search_public_theses` RPCs still need direct-client permission/visibility inspection in item 4 even though this browse path no longer calls them.
- All discovery queries retain the existing server-only admin-client architecture with explicit visibility predicates; they do not establish deployed RLS correctness. Backend work must still inspect direct anonymous/authenticated Data API, RPC and Storage paths. No backend contract change is required for these application edits; deployed support for the documented PostgREST operators/embeddings must be confirmed during authorized checks. Query failures return an error, without an unscoped fallback.
- No tests were authored/run, and no build, lint, type check, app launch, browser automation, live query, seed, commit, push or pull was performed. Bun/Docker and other unrelated edits were preserved.

Manual handoff: [Repository access manual verification](repository-access-manual-verification.md). User will launch the app and perform checks after code review; automation remains gated separately.

Primary files: `Alexandria/app/home/page.tsx`, `Alexandria/lib/services/thesis-service.ts`, affected filter/search callers and DTOs.

1. Apply visibility before filtering, count, ordering, limits and pagination. Do not filter only a completed RPC page and retain its original total.
2. Apply supported search semantics consistently to eligible WIP and completed work: title/abstract/author/tag search, research area, tags, year, program and study type. Current WIP queries only search titles and omit area/tag filtering.
3. Keep a stable combined order and accurate totals/limits. Do not append unlimited WIP after a limited completed-results list.
4. Scope dynamic year options, related records and any exposed tag-suggestion service to permitted records. Preserve the current free-form tag UI; do not add a suggestion feature.
5. Use the existing backend contract where adequate. If a changed RPC is necessary, record exact argument/return fields and required behavior for the backend task. Integrate only after that contract is confirmed; no invented RPC or permission-broadening fallback.

Review outcome: all discovery responses and derived metadata use the same eligible dataset. Unresolved backend dependencies remain explicit.

## Adjacent findings: report, do not silently expand scope

The review-detail loader's missing progress/approval select fields were fixed in slice 2 with explicit user agreement because acceptance needs those fields. WIP correction validation still rejects an empty publication date; that finding remains deferred. These findings came from source inspection, not execution. Include further adjacent fixes only if they directly block slices 1-3 and the user agrees to that expansion. No broad review-workflow changes.

## Item 4 - Paste into a separate backend conversation

```text
Help align Alexandria's deployed Supabase access restrictions. Start with read-only preflight and a drift report. Give me instructions to apply approved changes manually; do not modify live schema, data, Auth settings, Storage or application files automatically.

Source worktree: C:/Users/Peace/Documents/vscode/Personal Projects/Alexandria-repository-progress
Branch: codex/repository-progress-alignment. Recheck current HEAD and read docs/project_specification.md. The original Alexandria folder is a different main checkout.

Policy: active Alexandria accounts are admitted DCISM students/alumni. Roster/email verification belongs to another task. Guests may access accepted completed records/PDFs; active members additionally access accepted WIP and available documents/covers. Pending/flagged/trashed/null-progress records stay out of general discovery; preserve existing owner/staff exceptions.

1. Confirm the project/environment. Inspect actual progress fields/constraints, theses and related author/tag/file/media RLS/grants, current_user_is_active, search/tag RPC definitions and EXECUTE grants, Storage policies and bucket public/private flags. Local SQL is not deployed truth.
2. Inspect direct Data API/RPC/Storage paths, not only app callers. Public responses must not disclose WIP metadata, IDs, tags, year options, counts or assets. A public bucket URL stays public even if the app hides it.
3. Agree a search contract with the application work: derive viewer scope from a trusted session, never client-supplied role/user ID; apply visibility before search/facets/count/order/pagination. Return exact RPC names, arguments, fields, count semantics and role behavior. Do not invent or deploy a speculative API.
4. Distinguish service-role calls from ordinary anonymous/authenticated requests. SQL Editor results alone do not establish user-level permissions.
5. Report mismatches first. After I approve the exact change, provide minimal SQL/configuration steps, prerequisites/recovery notes and separate read-only postflight instructions. No blind historical SQL replay, cleanup, bulk deletion, account provisioning or new features.
6. Return what was applied/observed, final RPC signatures and access/bucket behavior, plus unresolved dependencies. Do not export personal lists, credentials or private storage keys. Regression tests belong after implementation; claim no checks passed unless actually authorized and observed.

Application handoff after slice 3: home discovery now reads the existing theses/author/tag tables through a server-only admin client with explicit accepted/progress predicates, exact counts and PostgREST embeddings. It no longer invokes search_public_theses or get_tag_suggestions and requests no new RPC. Inspect those old RPCs anyway because direct clients may still call them. Confirm foreign-key embedding/filter support, visibility/grants for direct client calls, and existing public asset reconciliation. Do not broaden RLS or grants merely to make the privileged application query succeed.
```

This conversation may implement independent application changes while the backend work proceeds. Code needing a changed backend contract waits for that contract. Existing public assets require backend coordination; do not declare complete privacy from UI changes alone.

## Item 5 - Deferred regression phase

After application implementation and required backend alignment, write/update focused tests. Cases: guest/member/alumnus/deactivated access; non-owner member; direct WIP detail/PDF/cover URLs; public completed downloads; owner/staff boundaries; null progress; search/facet/count/page consistency; sign-out and account switches. Coordinate admission cases with the separate email task.

Update existing PDF fixtures with progress and replace the old guest-download-denial expectation. Unit/service mocks do not establish deployed RLS correctness; integration assertions use ordinary anon/member clients, not service-role credentials.

Present code/tests for review. Run tests, lint, type checks, builds or development servers only after `Human review approved; run verification.` Browser/E2E needs separate explicit approval. Fixture/account/data writes require approved setup/environment; do not seed the cleared production repository automatically. The user's latest test-deferral instruction overrides a default test-first sequence.

## Completion states

- Planned: this document scopes 1-3, supplies item 4 instructions and defers item 5.
- Application implemented: scoped changes presented for human review; backend/account dependencies identified; checks not yet run.
- Backend aligned: separate task supplies observed deployed configuration and agreed contracts.
- Verified: deferred checks run after approval; record source commit/environment/outcomes and any unrun checks.

## References

Policy: `docs/decisions/repository-access-and-progress-policy.md` and `docs/Alexandria PRD.md`. Backend reference only: `docs/sql/db_schema.sql`, `docs/sql/changes/20260725023301-add-search-rpc.sql`. Preserve the user's engineering/human-review rules and project `AGENTS.md`. `workflow-caveman` affects communication only.

Query references consulted for slice 3: [PostgREST embedded-resource filtering](https://docs.postgrest.org/en/v14/references/api/resource_embedding.html#or-filtering-across-embedded-resources), [operators](https://docs.postgrest.org/en/v14/references/api/tables_views.html#operators), [reserved-character quoting](https://docs.postgrest.org/en/stable/references/api/url_grammar.html#reserved-characters), [Supabase exact counts](https://supabase.com/docs/reference/javascript/select), and [inclusive ranges](https://supabase.com/docs/reference/javascript/range). The Supabase changelog was consulted; no dependency upgrade was made.

UI direction: existing Alexandria browse controls/tokens govern. Accurate results and predictable navigation are the goal; personal style changes are out of scope. Previous/Next use existing outline buttons and the existing pending/focus-restoration context. No decorative motion added. Knowledge sources: `.agent/global_instructions.md`, `.agent/workflows/caveman.md`, `.agent/skills/ui-ux-design/design-governance/SKILL.md`, its `references/slop-posture.md`, and the Explore, Supabase, database preflight and TDD skill instructions. Explicit user test deferral overrides automatic test-first/verification guidance.
