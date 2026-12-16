# Close old thesis access paths

The December 1 audit found Supabase guest access rules that could expose metadata about accepted work in progress if those records exist there. Old pages, database APIs, and file links can keep working after the new site opens. Review those paths before relying on the pilot's access rules.

Suggested branch is `codex/dcism-pilot-legacy-access` if app routing or SQL changes are needed. Prepare the inventory locally and confirm live behavior with the Supabase project owner.

## Prepare locally

- Map the older app routes, table access, database functions, and file buckets. Record each thesis path that still has a caller, including any rollback path. Preserve the Supabase Auth and profile access the app uses.
- Draft the narrow changes needed to close unused thesis paths or give retained paths the same access rules as DCISM. Check for old write paths so there is one active thesis writer after cutover.

## Finish at cutover

- Recheck current grants, row policies, database functions, and bucket settings. Using approved fixtures and accounts, show that guest requests cannot reveal restricted metadata or files through any retained path. Confirm that intended public reads and sign-in still work.

Start with the [December 1 access audit](../../reports/2026-12-01-alexandria-supabase-access-audit.md) and the [repository access policy](../../decisions/repository-access-and-progress-policy.md).
