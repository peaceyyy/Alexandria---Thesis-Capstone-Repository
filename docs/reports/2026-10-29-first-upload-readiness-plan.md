# Safe Testing Before the First Real Uploads

> **Archive note:** Historical Supabase-only rehearsal proposal. For DCISM, use the [pilot sign-off](../plans/dcism-pilot-plan.md#sign-off-before-importing-real-theses) and [staging public-release acceptance plan](../plans/study-public-release-plan.md).

Date: 2026-10-29

Status: Proposed plan. No test project, accounts, files, records, configuration,
or automated checks have been created or executed by this document.

## Goal

Prove that Alexandria can save, review, discover, and serve papers to the correct
people before inviting batchmates and seniors to upload real work. Keep the
production repository clean and the test setup small.

This plan follows [Repository Access and Progress Policy](../decisions/repository-access-and-progress-policy.md).
The application implementation plan in the sibling
`Alexandria-repository-progress/docs/project_specification.md` supplies the more
specific rule that WIP must be accepted before other community members can
discover it. Pending, flagged, trashed, and null-progress records retain only
their explicitly permitted owner/staff access.

## Smallest recommended environment

Use one separate hosted Supabase project named **Alexandria Test**, connected to
an isolated local copy of the application. No public preview website is needed
for the initial pass.

| Component | Minimum scope |
| --- | --- |
| Supabase | Separate project with its own database, Auth, Storage, and credentials |
| Application | Reviewed implementation branch in an isolated worktree; record the actual commit tested |
| Backend structure | Relevant tables, relationships, functions, grants, RLS policies, triggers, and bucket settings reproduced from inspected production |
| Accounts | Five test identities: owner/member, non-owner member, deactivated member, moderator, and admin |
| Records | Six clearly marked synthetic records covering the access matrix |
| Files | Two tiny fabricated PDFs and one cover image; upload separate object copies where record ownership/linkage requires them |

Confirm the account has an available Free project slot before project creation.
Do not upgrade a plan or provision paid branching automatically. If a free slot
is unavailable, discuss local Supabase as the fallback before choosing a paid
resource. The local fallback requires its own runtime/setup check.

## Environment boundaries

- Keep production's project reference and the test reference in a small setup
  record. Check the dashboard reference before each manual SQL operation.
- A future sample-data script must refuse to run unless its target exactly
  matches the approved test project; it must reject the production reference.
- All application settings must consistently target the test project, including
  the server-only service key. Never mix test public settings with production
  privileged credentials.
- Keep credentials in ignored local environment configuration. Record variable
  names and project references in evidence, never secret values or user tokens.
- Use localhost Auth redirects for this local app. Do not change production
  redirects or weaken production admission settings to facilitate testing.
- Use only fabricated paper content and dedicated test identities. Do not copy
  real student accounts, password hashes, private papers, or roster lists.
- Database rows alone do not test PDF/cover protection: upload actual harmless
  objects through Storage and link them to the intended records.

## Preparation sequence

### 1. Inspect production without changing it

Confirm the production project and availability. The earlier report of an
inactive project must be rechecked; it is not a permanent assumption.

Capture only the relevant structure and aggregate state:

- Progress/approval columns, defaults, nullability, and constraints.
- Table relationships, row-level security (RLS), table/column grants, and policies
  for theses, authors, tags, files, media, and relevant account helpers.
- Active-account checks and the definitions/signatures/EXECUTE grants of
  submission, correction, review, search, and tag functions.
- Storage policies, bucket public/private flags, limits, and aggregate asset
  linkage. Do not publish private object keys in the report.
- Relevant Auth behavior and application environment expectations.

Deliver a drift report: observed live behavior/configuration versus the approved
policy and current application contract. SQL Editor inspection uses elevated
permissions and does not establish that ordinary clients are restricted.

### 2. Prepare and review a reproducible test baseline

The [SQL ledger](../sql/README.md) explicitly says historical SQL files are not a
runnable setup chain. Build a reviewed baseline from current live definitions;
do not blindly replay archived snapshots or historical changes.

Reproduce the relevant production structure in the test project, then apply the
separately reviewed access corrections there. Record what was copied and what
was changed. Recreating tables alone is insufficient: functions, privileges,
policies, relationships, Storage, and relevant Auth settings must agree too.

Project creation and backend configuration are manual owner actions. Supply the
exact SQL/configuration instructions and recovery notes for review before the
owner applies them. Report any missing dependency rather than adding speculative
APIs, roles, or fields.

### 3. Prepare the sample packet

Use a common title token such as `ALEXANDRIA_ACCESS_TEST` to compare results and
counts. Also give restricted records unique tags and years to detect leaks in
suggestions, filters, and related discovery. Alternate thesis/capstone types and
CS/IT programs so basic filtering is exercised.

| Sample | State | Required material | General visibility |
| --- | --- | --- | --- |
| T01 | Accepted + completed | Final sample PDF, proposal approval date, publication/presentation date, test venue and example publication URL | Guest and active community |
| T02 | Accepted + in_progress | Proposal approval date, proposal sample PDF and cover | Active community only |
| T03 | For review + in_progress | Proposal approval date and proposal PDF | No general discovery; owner/staff exceptions |
| T04 | Flagged + in_progress | Proposal approval date, proposal PDF and sample feedback | No general discovery; owner/staff exceptions |
| T05 | Trashed | Harmless metadata | No general discovery; existing staff exceptions |
| T06 | Null progress | Harmless metadata | No general discovery; explicit owner/staff exceptions |

Use `[TEST]` in every title and a visible “Fabricated test document” notice inside
the PDFs. An example publication URL in this isolated dataset is synthetic; it
does not count as genuine staff verification of a real publication.

Create test accounts through a reviewed Auth setup; never insert raw Auth rows
or fabricate production identities. Use dedicated email addresses controlled by
the testers where required. Confirm approved test-account setup separately.
Test ordinary member access with a non-owner identity. Student/alumni affiliation
must not change the agreed active-community visibility; reuse the non-owner test
identity in a separately recorded alumni-affiliation case if appropriate.

Create the normal submission cases through the application when practical, so
the test covers field persistence. Use a reviewed test-only fixture operation
for states that cannot be entered normally, such as null progress. Keep exact
fixture IDs in the restricted test log, not in production data.

### 4. Review implementation, then execute focused checks

After code/test review, execution requires the user's explicit instruction:

> Human review approved; run verification.

Approval of this planning document does not execute checks or authorize fixture
writes. Approve the test project and sample/account setup before those writes.
Browser/E2E automation needs separate explicit approval. Manual browser checks
may be performed by the owner and recorded as manual observations.

Check the following using real ordinary sessions where backend enforcement is
being asserted. Service-role access may inspect setup or prepare approved test
data, but cannot prove guest/member authorization.

- Guest: T01 metadata/PDF allowed; T02 detail/PDF/cover denied even with copied URLs.
- Non-owner active member: T01 and T02 allowed; T03–T06 absent from general discovery.
- Owner/staff: intended preview, correction, review, and trash boundaries preserved.
- Deactivated/missing profile: no community WIP grant; completed public access remains.
- Direct Data API, legacy RPCs, and Storage requests obey the same restrictions.
- Search/facets/tags/related results and totals contain only eligible records.
- Small page sizes preserve order, limits, and correct totals across pages.
- Submission/correction actually persist progress and approval date; WIP does not
  require publication data; Completed rejects missing required publication data.
- Sign-out/account switches do not reuse another user's WIP response. Newly
  requested asset links are denied after losing access. Record any remaining
  lifetime of an already issued signed link rather than claiming instant revocation.
- Unrelated field edits or review transitions do not silently erase progress.

Use the existing supported search contract. Inspect legacy RPCs even if the app
has stopped calling them, because direct callers may still reach them.

## Evidence and release gate

For each check, record the source commit, app URL/environment, Supabase project
reference, date/time, viewer category, sample label, expected result, actual
result, and status: Pass, Fail, Blocked, or Not run. Record response status and
sanitized counts/fields where useful. Never save credentials or private bytes.

Readiness requires:

- The applicable access cases pass, including direct guest WIP denials and
  positive non-owner community access.
- Progress fields survive submission/review/correction, and required metadata
  rules are enforced at their intended server/database boundaries.
- No unresolved restricted metadata, count, PDF, or cover disclosure remains.
- Reviewed changes are manually applied to production with narrow read-only
  postflight checks; production settings are compared with the tested baseline.
- The intended deployment runs the reviewed application version. Record that
  deployment separately; a Git commit or local pass is not deployment evidence.

Production with no WIP records cannot positively prove WIP access. Retain the
isolated evidence and production configuration comparison; keep any unavailable
production scenarios explicit. Do not add fake public production papers merely
to obtain a passing check.

After these conditions are met, invite two or three trusted real uploaders first.
Confirm the first genuine submission/review journey before broader invitations.

## Keep this bounded

Defer MP4s, automatic thumbnails, hosting migration, public preview hosting,
automated deployment pipelines, roster imports, and a large sample library.
Account admission/email verification stays with its separate task; this plan
tests the current agreed active-account contract.

Keep the test project available for short regression checks. Any later removal
must explicitly target the test project; never use broad cleanup commands or
copy test Auth/data/media into production. No cleanup is authorized by this plan.

## References

- [Repository policy](../decisions/repository-access-and-progress-policy.md)
- [SQL ledger and replay restrictions](../sql/README.md)
- [Supabase environment workflow](https://supabase.com/docs/guides/deployment)
- [Supabase Free project limits](https://supabase.com/docs/guides/platform/billing-on-supabase)

Knowledge sources used to prepare this plan: project `.agent/global_instructions.md`,
the repository policy, the SQL ledger, the application environment example and
package configuration, and the Supabase/live-database-preflight skill guidance.
Cloud limits must be reconfirmed at provisioning time.
