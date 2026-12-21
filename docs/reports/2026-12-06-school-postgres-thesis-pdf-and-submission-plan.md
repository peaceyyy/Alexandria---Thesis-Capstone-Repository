# DCISM thesis detail, PDF delivery, and submission

> **Archive note:** Historical implementation plan for the initial school detail, PDF and submission slices. See the [pilot plan](../plans/dcism-pilot-plan.md) for follow-on work.

**Implementation handoff for `school-postgres-migration`**. Review and ship each slice independently.

## Goal and current baseline

Make a school-backed browse card open a thesis detail page and an authorized PDF on DCISM staging. Then make a staging submission create both its thesis record in DCISM PostgreSQL and its PDF on DCISM disk. The target architecture keeps Supabase Auth for identity and sessions and makes DCISM authoritative for Alexandria's profiles, roles, theses, files, and review workflow. The first two slices continue to use the existing active-profile resolver while the profile cutover is designed separately.

| Area | Baseline |
| --- | --- |
| Staging | The owner launched `3d3b2c07` under Bun 1.4.2 on `127.0.0.1:20348`. The Custom app at `alexandria-staging.dcism.org` preserves the original Host header. Manual guest and moderator browse results are in the runbook. Confirm ordinary-member visibility and the final supervised start state before unattended testing. |
| PostgreSQL | The dedicated browse login can read `alexandria_scratch.theses`, `thesis_authors`, and `thesis_tags`. The scratch browse schema defines those three relations. Six synthetic records were loaded. The imported `profile_links` record role and activation at export time. |
| Filesystem | The owner verified that `~/alexandria-data/staging/thesis-pdfs/` resolves outside the staging site directory, is owned by the staging SSH user with mode `0700`, and supports write, read, and cleanup from Bun. Verify that the supervised process runs as that user. |
| Application | The staging hostname and flag select the school list query. School cards currently have no detail links. The existing detail, file, upload, and review routes use Supabase. Both the upload wizard and the existing submission popup call the Supabase-backed submission action. |

See the [staging runbook](2026-12-02-school-postgres-connection-and-import-preflight.md), [migration roadmap](2026-12-02-school-postgres-data-migration-plan.md), [scratch browse schema](../sql/changes/school-postgres-scratch-browse.sql), and [repository access policy](../decisions/repository-access-and-progress-policy.md).

## Review boundaries

Work in the existing migration worktree and preserve the unrelated environment and runbook edits. Use a named reviewed commit for staging. Stop after preparing each code and SQL change for human review. Wait for `Human review approved; run verification.` before running application checks, tests, or builds. Browser automation, school deployment, live DDL or grants, and fixture writes require their applicable separate approvals.

Before proposing modifying SQL, inspect the live scratch schema, constraints, and grants read-only. Check for any existing file or submission metadata and verify the referenced thesis ID types, role memberships, and sequence privileges. Record the target database and schema, the observed baseline, and any drift. Put DCISM school SQL under [the school SQL ledger](../sql/school-postgres) and pair modifying scripts with focused read-only preflight and postflight checks. The application connects with separate non-owner roles. Keep actual credentials in private runtime configuration.

## Slice 1 — school detail and PDF delivery

### Route and metadata contract

- Add staging-only school routes at `/school/theses/[thesisId]` and `/api/school/theses/[id]/file`. Reuse the existing exact-host and `DCISM_POSTGRES_BROWSE_ENABLED` gate server-side on both routes. Reject requests outside the gate before opening a connection. Keep the existing Supabase routes for their callers. School and Supabase IDs can overlap, so make the card's source determine its route.
- Link only school browse results to the new detail route. Reuse the existing detail presentation and safe return-to-browse behavior. Read the detail and file reference from the same school record. Render the fields present in the scratch schema and omit unavailable sections. Keep the body and links free of internal file keys and filesystem paths.
- Reuse the existing school connection pool and parameterized queries. Keep the read login read-only and, after schema approval, grant it SELECT for the minimum file metadata it needs. When the catalog confirms the table is absent, add a school thesis-file relation with a foreign key to `theses.id`, one primary PDF reference per thesis, a unique private storage key, PDF content type, byte size, and checksum. Preserve the ability to represent a thesis with no PDF by allowing it to have no file row.
- Define a server-only `DCISM_THESIS_PDF_DIR` for the absolute, verified storage root. Store a server-generated opaque basename such as `<uuid>.pdf` in the file row. Keep the directory root in process configuration. Ship env documentation with blank credential values.

### Viewer authorization and serving bytes

- Resolve the viewer on the server with `getCurrentUser()`. Reuse `getThesisAccess` for detail, PDF preview, and download. Read status, progress, and submitter ID from the school record. Apply authorization independently on the detail page and the file request. Treat a missing or inactive profile as guest scope. The `profile_links` snapshot cannot grant access.
- Keep preview inline and handle `?download=1` as an attachment only when `canDownloadPdf` permits it. An unauthorized detail or PDF request should return a generic 404 on these new school routes. Missing records and missing referenced files should also fail safely. Surface configuration or I/O failures with a generic error and sanitized server logs.
- Open only the expected opaque key format within the configured private directory. Use the verified directory as the root and require a regular file. Reject invalid keys and symbolic links. On DCISM Linux, open the final file without following a symlink and validate the opened file with `fstat`. Stream from that handle and close it on completion, error, or client abort. The browser supplies a thesis ID and the preview/download choice.
- Serve the bytes through the application with `application/pdf`, a sanitized `Content-Disposition` filename, and private, non-cacheable responses. A full streamed response is enough for the first slice if the intended PDF viewer opens files within the current 10 MiB limit. Check the viewer on staging before adding range support.

### Fixture and acceptance checks

After separate fixture approval, copy the one-page synthetic PDF into the verified directory under distinct generated keys. Attach references to the existing `alexandria-qa Completed` and `alexandria-qa Member WIP` records after confirming their IDs on the target. Record the IDs, keys, size, checksum, and fixture owner in a manifest. Keep the current scratch rows and their IDs.

| Case | Expected result |
| --- | --- |
| Guest opens completed card, preview, and download | School detail opens. Inline preview and attachment both serve the expected bytes. |
| Guest opens a copied WIP detail or PDF URL | Generic 404 with no metadata or PDF bytes. The WIP search still has zero guest results. |
| Ordinary active member opens accepted WIP | Detail and available PDF open. Signing out denies a fresh WIP request. |
| Pending and flagged owner or staff | Owner preview follows the existing exception and owner download remains denied. Staff and admin behavior follows the shared policy, including the moderator restriction on trash. Use approved fixtures for these cases. |
| School ID overlaps a Supabase ID | The school link, file request, and returned bytes all refer to the school record. |
| File absent, invalid key, or symlink | Controlled failure, with no private path or file bytes returned. |
| School mode off or another hostname | School routes return 404, and the existing browse and Supabase links work through their normal paths. |

Run focused local tests for route gating, copied-link authorization, preview versus download, and file handling. After build approval, repeat the guest and ordinary-member cases over the real staging HTTPS proxy. Keep covers and related-record discovery for later slices.

## Slice 2 — school upload and submission

Open this slice after Slice 1 is reviewed and a scoped DCISM write login is approved. Retain the browse role as read-only.

1. **Wire the school upload entry point.** Add a staging-only `/school/upload` route, reachable when the existing school browse gate and a separate server-side upload flag are enabled. Reuse the current upload wizard and validations. Use a school-specific server action that enforces the same gates and verifies the session independently. Existing Supabase upload and staff publish callers keep their own flow. Add a minimal school-owned submissions view or a success link to the new school detail route so the submitter can find the pending record. Keep the distinction clear in navigation.
2. **Validate and authorize on the server.** Use the existing department, research area, progress, and file validators. Derive submitter identity from the active session and persist the normal `for_review` status. Preserve authors and advisers, tag and research-area IDs, recommendations, and lessons learned. Add missing scratch columns only where the upload contract needs them. Apply the approved progress rules to both form and server. WIP requires proposal approval and may include a proposal PDF with blank publication fields. Completed submissions require the approved dates, venue, link, and final PDF. Preserve the 10 MiB file limit and current multipart allowance. Leave covers out of the first school upload UI until they have a school-backed path.
3. **Save one submission consistently.** Use a separately configured write pool that requires the scoped school credential. Write any validated PDF under a new private generated key using a temporary file on the same filesystem and promote it before committing the database reference. Insert the thesis, authors, tags, and file metadata in one PostgreSQL transaction. Give each submission attempt a stable request ID with uniqueness under the submitter's ID so a retry can recover the committed record. For a confirmed transaction failure, remove only the new file created by that attempt. If the commit outcome is uncertain, resolve it by request ID before cleanup. Record any unreferenced files for reviewed reconciliation.
4. **Keep privileges and status transitions narrow.** Grant only the needed school table and identity-sequence operations. The staging submission action can create its initial record and file reference. Staff review, corrections, acceptance, and file replacement belong in the next workflow slice. Use a reviewed synthetic fixture to exercise each separately.

### Upload acceptance checks

- Submit the provided synthetic **Alexandria QA Campus Room Finder** as WIP with blank publication fields. Confirm the PDF bytes are in the private directory and the school thesis, author, tag, and file rows agree with the submitted values. The owner can reach the pending submission and preview its PDF under the shared policy.
- Repeat with no PDF for WIP. Verify the submission succeeds with no file row. Verify a completed submission without its required PDF or publication evidence is rejected before writes.
- Check guest, different ordinary member, and signed-out access to the pending detail and copied file URL. Check an approved completed fixture through its normal public read path.
- Exercise duplicate submits, a file-write failure, and a database rollback in an isolated setup. Expect one successful record per request, no partial metadata, and no deletion of a file referenced by a committed row.
- Confirm the staging school form uses only the school writer and filesystem for the upload, and the existing Supabase form and file endpoints still pass their relevant regression checks. Prove the role cannot create schema objects or write outside its intended tables.

## Handoff, rollback, and follow-on work

For review, deliver the changed file list, named assumptions, proposed schema and grant scripts with matching checks, and the acceptance cases that remain pending. After approval, run targeted tests, lint, type-checking, and a production build with Bun 1.4.2. Record the reviewed revision, staging settings, real session results, and process supervision evidence in the [staging runbook](2026-12-02-school-postgres-connection-and-import-preflight.md).

If a staging release needs rollback, turn off the affected gate and restore the previous reviewed build. Keep committed school records and private files available for reconciliation. Disable school writes first if any submissions exist and preserve one authoritative writer.

Follow with school-backed review and correction, covers, and a separately reviewed app-profile cutover. For that cutover, use the verified Supabase Auth subject as the key to an authoritative DCISM profile. Move activation and role administration together with profile reads. Continue sign-in and session management through Supabase Auth.
