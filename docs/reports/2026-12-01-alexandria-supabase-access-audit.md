# Alexandria Supabase access audit

**Supabase inventory captured 2026-12-01. School PostgreSQL preflight updated 2026-12-02 (Asia/Taipei).**

| Live check | Observed result |
| --- | --- |
| Project lookup | The Supabase connector confirmed Alexandria, reference `fwqeevjyglgynaccdiyz`. It was initially `INACTIVE`. After the owner resumed it, it moved through `COMING_UP` and `RESTORING` to `ACTIVE_HEALTHY`. |
| Database availability | The first probe returned “Database is possibly not accessible at the moment.” After recovery, the connector read PostgreSQL catalogs, bucket settings, and aggregate counts from the `postgres` database. |
| Migration target | The user intends to rehearse in Supabase and later move to a university server. The supplied hosting screenshot lists PostgreSQL at localhost port 5432 for applications on that server. A scratch school database and schema privileges are confirmed below. Application runtime and private file storage still need confirmation. |
| Staging lookup | The connector returned zero development branches and identified the organization as Free. Hosted branching is unavailable on this plan. No branch or staging project was created. [Supabase plan comparison](https://supabase.com/pricing) |

The Supabase audit used catalog and aggregate reads. Ordinary guest, member, and staff behavior on the deployment remains untested.

## Live schema, access, and Storage

All eight inspected public tables exist and have RLS enabled. None forces RLS on its owner. The thesis-to-author, tag, file and media foreign keys are present. The live author FK cascades on thesis deletion and sets the linked user ID to null on user deletion. The reference schema omits those actions, so preserve the live dependency behavior deliberately when planning transfer or cleanup.

### Migration findings

| Priority | Finding | Evidence and decision |
| --- | --- | --- |
| Blocker before accepting WIP | Guest reads can include accepted WIP and unclassified records. | `anon` has SELECT on `theses`, `thesis_authors` and `thesis_tags`. The guest policies use only `review_status = 'accepted'` on the thesis. Both legacy discovery RPCs can be executed by `anon`, `authenticated` and `PUBLIC`. Their bodies add no progress filter. The resulting metadata, IDs, tags and counts can exceed the intended guest scope when relevant rows exist. Decide whether to retire or retain the legacy entry points and scope retained access before uploads. |
| Blocker before WIP submission and review | The deployed write path predates the progress policy. | `theses.project_progress` is nullable and checks allowed values. `proposal_approved_on` is nullable. No inspected table constraint or user trigger enforces the WIP or completed requirements on `theses`. The deployed submit RPC requires a publication date and an uploaded PDF and inserts neither progress nor proposal approval date. The modifier RPCs inspected do not update either field. The app’s current acceptance and correction paths also call RPCs missing from this live project. Reconcile the full write path on the migration target before enabling submissions. |
| Review data drift | Progress and approval date cannot be referenced by deployed review comments. | Both the table's field check and `add_review_comment` exclude `project_progress` and `proposal_approved_on`. The table allows `teaser_thumbnail`, while the deployed RPC whitelist also excludes it. Align the table constraint with the approved RPC fields and app expectations. |
| Trash read boundary | Direct table access is broader than the app and staff search RPC. | The live authenticated thesis SELECT policy allows the owner and active moderator or admin without a trash exclusion. The author, tag and file metadata policies follow the same broad parent rule. Live staff search and status transition RPCs enforce admin-only trash handling. Align direct reads while preserving intended owner preview and staff review. |
| Least privilege | `thesis_media` has wider ordinary-role grants than its use requires. | Both ordinary roles have SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER, with RLS enabled and zero policies. RLS blocks ordinary row access under those grants. Review the grant scope before carrying it into the new system, including privileges outside row policies. |
| Asset continuity | One private PDF object is unlinked, and future public covers need explicit classification. | At inspection there were zero thesis rows, zero staged or public cover objects, and one private PDF object without a `thesis_files` row. Inventory the object's ownership and purpose privately before deciding whether it belongs in the migration manifest. Leave it in place meanwhile. Public cover exposure is a configuration risk here, with no existing public cover object found in this snapshot. |

The active-profile helper checks `auth.uid()` against `public.users.id`, requires a null `deactivated_at`, and optionally checks the stored role against the requested role set. The inspected accounts comprise one active member, two active moderators and one active admin, with zero inactive profiles and zero Auth accounts missing a profile. A member-owned fixture would need an additional isolated ordinary member to prove the non-owner member case. Keep the negative identity case isolated. No real account needs a role or status change.

### Effective table and Storage grants

- `anon` has SELECT on theses, authors and tags only among the inspected public tables, except for the broad media grants above. `authenticated` has SELECT across the eight inspected tables, with the same exception for media. There were no explicit per-column ACLs on those tables.
- Authenticated SELECT is generally subject to the active-profile requirement. File metadata has an authenticated policy and no guest grant or guest policy. The app can serve an authorized guest completed PDF through its own route and signed URL.
- `storage.objects` has four policies: active authenticated users can insert or delete objects in their own upload folders for the private PDF and staging buckets. No ordinary-role SELECT policy was observed for `storage.objects`; there were no `storage.buckets` policies. Both tables have RLS enabled. Public bucket delivery still depends on the bucket flag.
- `thesis_files_bucket` is private, PDF only, 10 MiB. `thesis_teaser_staging` is private and `thesis_teasers_public` is public. Both cover buckets allow JPEG, PNG and WebP up to 5 MiB.

### Deployed RPC contract

All listed routines are owned by `postgres`. Definer routines use `search_path = pg_catalog, public`. The legacy discovery functions are invoker routines with no configured search path. Grant columns show effective privileges for the ordinary roles and the ACL entry for `PUBLIC`.

| Signature and defaults | Result | Context | anon | authenticated | PUBLIC |
| --- | --- | --- | --- | --- | --- |
| `add_review_comment(target_thesis_id bigint, target_field_key text, comment_body text)` | `bigint` | Definer | No | Yes | No |
| `admin_update_submission_metadata(target_thesis_id bigint, payload jsonb, correction_reason text)` | `void` | Definer | No | Yes | No |
| `current_user_is_active(required_roles text[] DEFAULT NULL::text[])` | `boolean` | Definer | No | Yes | No |
| `get_tag_suggestions(partial_tag text, max_results integer DEFAULT 10)` | `TABLE(tag text)` | Invoker | Yes | Yes | Yes |
| `replace_flagged_submission_file(target_thesis_id bigint, target_storage_path text, target_file_type text)` | `void` | Definer | No | Yes | No |
| `resubmit_flagged_submission(target_thesis_id bigint)` | `void` | Definer | No | Yes | No |
| `save_flagged_submission_correction(target_thesis_id bigint, payload jsonb, target_storage_path text, target_file_type text)` | `void` | Definer | No | Yes | No |
| `search_public_theses(search_query text DEFAULT NULL::text, year_from integer DEFAULT NULL::integer, year_to integer DEFAULT NULL::integer, departments text[] DEFAULT NULL::text[], research_areas text[] DEFAULT NULL::text[], study_types text[] DEFAULT NULL::text[], tags text[] DEFAULT NULL::text[], page_number integer DEFAULT 1, page_size integer DEFAULT 20)` | `TABLE(thesis_id bigint, total_count bigint)` | Invoker | Yes | Yes | Yes |
| `search_review_submission_ids_v2(p_query text DEFAULT NULL::text, p_scope text DEFAULT 'title'::text, p_review_status text DEFAULT NULL::text, p_department text DEFAULT NULL::text, p_research_area text DEFAULT NULL::text, p_page integer DEFAULT 1, p_limit integer DEFAULT 20)` | `TABLE(thesis_id bigint, total_count bigint)` | Definer | No | Yes | No |
| `set_review_status(target_thesis_id bigint, next_status text)` | `void` | Definer | No | Yes | No |
| `submit_thesis_transaction(payload jsonb)` | `bigint` | Definer | No | Yes | No |
| `update_flagged_submission(target_thesis_id bigint, payload jsonb)` | `void` | Definer | No | Yes | No |

No deployed function with any overload was found for these app call names in `public`: `accept_submission_with_teaser`, `admin_update_submission_metadata_with_deployment`, `update_flagged_submission_with_deployment` or `replace_teaser_thumbnail`.

The deployed legacy search returns each matching ID with the pre-pagination count, sorted by year and then ID descending. An empty page returns no count row. Tag suggestions return distinct matching tags, sorted ascending and limited by `max_results`. Both start from accepted records visible to the calling role. At this snapshot, the guest policies do not limit those records to completed progress. The active-account restriction applies to authenticated clients, including accounts with missing or inactive profiles. Ordinary Data API and Storage HTTP requests have yet to be exercised.

The staff search requires an active moderator or admin and reserves trash results for admins. `set_review_status` uses stored staff identity, limits trash and restore changes to admins, and updates review status without checking the requested academic completion fields. `save_flagged_submission_correction` delegates to the owner-checked metadata updater and, when provided, the PDF replacement RPC. The owner must submit a flagged record through the intended correction path before a runtime persistence check can pass.

## Source evidence and migration concerns

Source inspected in the separate `Alexandria-repository-progress` worktree on `codex/repository-progress-alignment` at HEAD `c2c27cdee8737e6ac9a115c74dca2e4fae8fce03`. The worktree was dirty, including the discovery service and asset routes. Record a reviewed commit that contains the actual application changes before rehearsing them.

| Concern | Source evidence and follow-up |
| --- | --- |
| Discovery and direct API access | `Alexandria/lib/services/thesis-service.ts` uses a server admin client with accepted status and viewer-specific progress predicates for browse, counts, related discovery and year options. Browse orders by year descending, then ID descending, before applying the page range. Confirm foreign key embeddings and effective table and column grants under ordinary roles. A successful app browse query leaves direct Data API grants and RLS unverified. |
| Legacy RPCs | The inspected application no longer calls the old search and tag RPCs. The local SQL filters both by accepted status without a progress predicate, so their results depend on the underlying grants and row policies. Inspect deployed bodies, ownership, security context and effective execute grants before deciding what to migrate. |
| Files and covers | The inspected PDF and cover routes authorize the viewer and use a 60-second signed URL TTL for private assets. Inventory `thesis_files_bucket`, `thesis_teaser_staging`, `thesis_teasers_public`, and the `storage.objects` policies. Check for linked and orphaned public WIP copies and cache metadata. An existing public Storage URL can still serve an asset after the app route blocks it. Verify that concurrent progress changes and cover publication preserve private access. |
| Progress through review | WIP requires proposal approval and can have a proposal PDF or optional cover. Completed work requires the final PDF, proposal approval and publication or presentation dates, venue, and publication link. The inspected correction validator rejects an explicitly empty publication date. Test a WIP correction without a publication date and read back persisted progress, dates and document links after the real submission and correction paths. |
| Identity and legacy records | The app requires a server-resolved active profile for the WIP grant. General discovery excludes pending, flagged, trashed and null or unknown progress. Confirm deployed active-profile checks and owner/staff exceptions, including the moderator and admin distinction for trash. Preserve unclassified records while excluding them from discovery. Roster and email admission are tracked separately. |

The local reference `docs/sql/changes/20260725023301-add-search-rpc.sql` defines two functions:

- `search_public_theses(search_query text DEFAULT NULL, year_from integer DEFAULT NULL, year_to integer DEFAULT NULL, departments text[] DEFAULT NULL, research_areas text[] DEFAULT NULL, study_types text[] DEFAULT NULL, tags text[] DEFAULT NULL, page_number integer DEFAULT 1, page_size integer DEFAULT 20)` returns `thesis_id bigint, total_count bigint`. It repeats the pre-pagination count on each returned row. Empty pages carry no count row.
- `get_tag_suggestions(partial_tag text, max_results integer DEFAULT 10)` returns `tag text`. It returns distinct matching tags in ascending order, up to the limit.

The deployed definitions matched these local signatures and pagination behavior. See the live contract above for grants and access scope.

## School PostgreSQL preflight

These results come from the owner's Adminer screenshots and readback on 2026-12-02.

| Check | Result |
| --- | --- |
| Connection and privileges | School PostgreSQL 17.12 responded in Adminer. `has_schema_privilege(current_user, 'public', 'CREATE')` returned `t`. |
| Transactional DDL and writes | `BEGIN`, both table creations, both inserts, and `ROLLBACK` each succeeded. The sample used `uuid`, `jsonb`, a primary key, and a foreign key with a valid reference. |
| Read-only postflight | `sample_table_gone = t` and `sample_file_table_gone = t`. The rollback left neither probe table in `public`. |

The probe covered the database login and a valid relational insert. On 2026-12-02, the owner also confirmed that Bun 1.4.2 on the school host returned `ok: 1` from PostgreSQL 17.12 at `localhost:5432`. The scratch catalog had no public relations and the owner could create a separate schema. An invalid foreign key insert, persistent app hosting, role authorization, and private file delivery remain untested. See the [connection and import preflight](2026-12-02-school-postgres-connection-and-import-preflight.md) for the first scratch schema and fixture proposal.

## Required behavior on any target

Use the approved repository policy as the acceptance criteria for a new Supabase project, school PostgreSQL, or another database. The live Supabase definitions above explain the gaps to avoid carrying forward.

| Requirement | Evidence required before enabling uploads |
| --- | --- |
| Guest and member access | A guest can find and open an accepted completed record and its final PDF. An active member who does not own an accepted WIP record can find it and open its available PDF and cover. A guest receives no restricted row, ID, tag, year option, count, or asset through the app, copied links, or any exposed API. General discovery excludes pending, flagged, trashed, and null or unknown progress. Apply visibility before related discovery, filters, counts, sorting, or pagination. |
| Submission and review | Through the actual app, submit WIP with a proposal approval date and an empty publication date. Verify saved progress, approval date, and document links after submission, flagged correction, resubmission, and acceptance. Completed acceptance requires the final PDF, proposal approval date, publication or presentation date, conference or venue, and publication link. Verify corrections and status changes preserve ownership and audit history. |
| Session and staff boundaries | Derive identity and role from the trusted session and active account. Use ordinary guest, owner, active non-owner member, moderator, and admin sessions. Verify pending and flagged access follows owner and staff rules and that only admins can see or operate on trash. An isolated inactive or missing profile has no WIP grant. Sign-out or deactivation denies new WIP requests. An already issued signed URL, if used, can work until its TTL expires. |
| Private asset delivery | A direct file or cover URL follows the same access rule as the record. Upload harmless fixtures through the actual app or file service. Verify the saved reference maps to real file bytes. Keep WIP assets private across publication and progress changes. |

For Supabase, inspect RLS, grants, RPCs, and bucket visibility. Account for each of the four missing RPCs identified above by implementing the approved contract or updating its caller. Retire unused legacy search and tag RPCs or verify that any retained endpoints follow the same visibility rules as the app.

For plain PostgreSQL or another backend, map each application operation to a supported server endpoint or transaction. Explicitly replace the Supabase identity helpers, Data API permissions, and Storage access controls at the appropriate boundaries. Test through ordinary sessions on the deployed app. Adminer and elevated SQL establish configuration and database capabilities.

## Resume the audit

Use the existing Supabase project as the behavior reference. If a hosted Supabase rehearsal is needed, use a separate staging project with synthetic data if a Free project slot is available, or use local Supabase. For the eventual move, prove one application flow on a scratch university PostgreSQL database early. Supabase-specific identity helpers, API roles and Storage policies need explicit equivalents in the school deployment. The school probes confirm the database version, schema privileges, and connectivity from a one-shot Bun process. Persistent hosting and private file storage remain open.

1. Source project access confirmed. Record which deployed app points to it and identify the isolated migration target.
2. Source catalog and aggregate inventory captured above. Repeat it against the chosen target before comparing or applying changes.
3. Report drift. Review precise changes and recovery prerequisites before applying approved changes in the chosen environment. Confirm each operation with a separate read-only check.
4. Confirm that the app derives viewer scope from the trusted session and applies it before filters, facets, count, order and pagination. Review deployed legacy RPCs as separate entry points.
5. Complete application review in the owning chat and record the reviewed commit.
6. After `Human review approved; run verification.`, run focused checks in the owning chat. Approve fixture writes separately and review the exact manifest for six states: accepted completed, accepted WIP, pending WIP, flagged WIP, trashed, and null progress. Use harmless PDFs and a cover uploaded through Storage, shared search terms, restricted-only tags and years, and a small page limit. SQL Editor and service-role results are for inspection.
7. Rehearse on the intended deployment with guest, non-owner member, owner, moderator and admin sessions, plus an isolated inactive or missing profile case. Browser automation requires separate approval. Remove only approved, manifest-listed fixture rows and actual files after recording the results, then invite a small upload group.
8. Record the date, tested and deployed commits, app URL, Supabase reference and environment, expected and actual results, failures, and checks left unrun.

## Access QA pass criteria

- Guests can open an accepted completed thesis and its PDF. Active non-owner members can also open accepted WIP and its available PDF and cover.
- Guests cannot retrieve WIP through copied detail, PDF or cover links, the direct Data API, legacy RPCs, or Storage. Direct reads reveal no restricted records, IDs, tags, year options, counts or assets.
- Pending, flagged, trashed and unclassified records stay out of general discovery. Owner preview and staff review follow the policy, including the moderator and admin distinction for trash.
- New WIP requests fail after sign-out or deactivation. A previously issued signed URL can work until its deployed TTL expires.
- WIP submission and correction preserve progress, approval date and document links. Filters, related discovery, ordering, totals and pages reflect only the viewer's permitted records.

See the [Repository access and progress policy](../decisions/repository-access-and-progress-policy.md) and [School hosting and backend transition plan](2026-10-05-school-hosting-and-backend-transition-plan.md).
