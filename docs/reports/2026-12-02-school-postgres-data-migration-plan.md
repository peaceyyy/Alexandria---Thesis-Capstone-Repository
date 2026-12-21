# Alexandria database migration to DCISM PostgreSQL

> **Archive note:** Original DCISM migration proposal. Use the [pilot plan](../plans/dcism-pilot-plan.md), [production runbook](../guides/dcism-production-cutover-runbook.md), and [identity ownership decision](../decisions/user-management-ownership.md) for follow-on work.

**2026-12-02 · Planning proposal for `school-postgres-migration`**

## Goal and scope

Move Alexandria's repository data and database operations from Supabase to school PostgreSQL in stages. Rehearse one browse operation with the app and database together on DCISM. Keep the current public Coolify deployment available. The longer term option is to run the frontend, application service, database, and private file delivery under DCISM administration.

The first slice is a synthetic, read-only repository query in staging. Authentication changes, UI redesign, transfer of real records, and hosting cutover are later decisions. Treat the reviewed repository progress patch and [approved access policy](../decisions/repository-access-and-progress-policy.md) as the expected behavior. Resolve the gaps in the [Supabase access audit](2026-12-01-alexandria-supabase-access-audit.md) when designing the target, so the migration does not reproduce its access and write behavior.

### Evidence

- School PostgreSQL 17.12 accepted the Adminer login, creation of UUID and JSONB columns and a foreign key in `public`, valid sample writes, and rollback. The two probe tables were absent afterward. The owner also ran a Bun 1.4.2 process on the school host and got `ok: 1` from the scratch database at `localhost:5432`.
- The school guide gives `localhost:5432` for code running on the school server. Its SSH tunnel instructions describe interactive access from a developer machine. The owner identified [Alexandria on Coolify](https://dcism-alexandria.gdgoc.tech/) as the current frontend. Network access from that deployment, campus ingress, service supervision, and school file storage still need to be confirmed.
- Alexandria already couples browse and detail to PostgREST in `lib/services/thesis-service.ts`, writes and review to Supabase RPCs in `submission-service.ts` and `review-service.ts`, identity to `auth-service.ts`, and signed files to Supabase Storage. A PostgreSQL connection string can replace the connection mechanism when the matching queries and transaction contracts are implemented.

## 1. Prove the hosting path

| Path | Conditions and use |
| --- | --- |
| Coolify to school service | Prefer this for the interim if the school allows a small HTTPS service. Alexandria's server calls a narrow API on the school host. That service talks to PostgreSQL at `localhost:5432`. Keep database credentials on the school host. Start with read operations using the current result shapes. Use campus-approved service authentication and verified viewer identity before enabling member or staff operations. |
| Coolify to school PostgreSQL over a private network | Consider this if DCISM supports a private route from the Coolify runtime and approves the access model. Prove the route and connection pooling before selecting this option. |
| App and database both on DCISM | Use this for the first rehearsal. The app reaches PostgreSQL locally. A disposable dynamic Next.js route passed over the school proxy. Confirm Alexandria sessions, private PDF streaming, and process supervision before a production decision. |

**Infrastructure proofs.** The owner confirmed the one-shot Bun-to-PostgreSQL query, Apache HTTPS proxy, and disposable dynamic Next.js production route at `alexandria-staging.dcism.org` on port `20348`. The first remaining dependency is a dedicated PostgreSQL browse login. Full Alexandria, school secret configuration, and process restart supervision remain to be proven.

The [connection and import preflight](2026-12-02-school-postgres-connection-and-import-preflight.md) contains the school-shell probe, the latest source counts, and the transfer boundaries for database rows, identity, and files.

## 2. Build the school schema from the application contract

| Area | Porting decision |
| --- | --- |
| Repository tables | Start with `theses`, `thesis_authors`, `thesis_tags`, `thesis_files`, `thesis_media`, review comments and audits. Bring over columns, ownership, key types, constraints, indexes and deletion behavior after comparing the dated live audit, the target catalog, and current callers. Prefer versioned, forward SQL migrations. Keep thesis IDs stable where existing links use them. |
| Profiles and identity | For staging use dedicated synthetic profiles. If Supabase Auth remains temporarily, validate its session on the server and map the verified subject to one local profile. Keep a single source of truth for role and deactivation throughout the transition. Represent profile foreign keys inside the school database. Supabase's `auth.users`, `auth.uid()`, and platform API roles need explicit equivalents when retiring that service. |
| Read rules | Preserve guest access to accepted completed work, active member access to accepted WIP, owner and staff exceptions, and admin-only trash. Scope rows before search, tags, years, related items, totals, sorting, and pagination. If a backend endpoint replaces a legacy RPC, preserve the behavior of supported callers and retire unused public entry points deliberately. |
| Writes and review | Design submission, correction, resubmission, review transitions and audit entries as database transactions. WIP requires proposal approval and may have a blank publication date and no PDF when unavailable. Completed acceptance requires proposal approval, publication or presentation details, the venue and link, and a final PDF. Preserve progress, dates, comments and document links. Make retries safe and serialize competing status changes. |
| Files | Keep file bytes separate from records. Retain the existing Storage service during the database-only stage if DCISM permits it. A later school FileStore must keep private bytes outside the web root and authorize each request before delivery. Record asset IDs, owner, byte size, checksum and target reference during any transfer. |

Use a least privilege app connection approved by the school. Keep migration privileges separate if DCISM can provision roles. Any authorization carried by a server endpoint must use verified session data and preserve the shared access policy. For direct connections, use parameterized queries. For the API option, expose operation-specific requests and return the DTOs already consumed by the Next.js service, beginning with browse filters, accessible rows, and the scoped count.

## 3. Ship in small slices

1. **Connectivity and inventory.** The local school Bun connection, scratch schema postflight, and lightweight dynamic HTTPS checks passed. Confirm the dedicated browse login and its privileges before connecting Alexandria on the school staging host.
2. **Read-only preview.** Apply the reviewed target schema in scratch. Create only approved synthetic fixtures in that target. Wire one repository list query through the server data service and leave the existing UI contract in place. Require matching guest and member records, tags and totals on synthetic data. Add detail and file authorization checks when those paths move.
3. **Write and review.** Add one complete WIP submit → flag → correct → resubmit → accept workflow. Verify proposal approval date, progress, file reference and audit history after every transition. Check member ownership, guest denial, moderator limits and admin trash. A separate app/backend task can own the caller or authentication work once a specific contract is identified.
4. **Data movement and cutover.** Choose the system of record for each service. Rehearse export and restore with synthetic data. Before real cutover, capture a fresh source and target inventory, verify row counts, identifiers, foreign keys, progress state, comments, audit records and file checksums, and agree on a write freeze and rollback owner. Use one writer during the switch. Rehearse restoring or reversing approved writes before opening uploads. Run implementation verification only after human review approval, with separate approval for browser automation and explicit authorization for live writes.

## 4. Adopt Bun as a separate reviewable change

- Make Bun the package manager for local work, CI and deployment. Pin the supported Bun version for local use, CI and Docker. Generate and review `Alexandria/bun.lock` from the current npm lockfile, and use frozen installs once it is available. Retire the npm lockfile in the same reviewed transition that removes npm consumers. Keep `.env.example` and the Next.js upload limit in the resulting image. [Bun lockfile migration](https://bun.com/docs/pm/lockfile).
- Inspect the current Coolify build and start configuration before changing it. Specify a pinned Bun installation for the chosen build path, preserve the existing app environment and upload limit, and prove the build and runtime in staging. For DCISM, confirm the Bun process and deployment mechanism with the host before choosing the school runtime.
- A clean dependency reinstall may remove the local `node_modules` copy first. Bun also creates `node_modules`, so its presence is expected. Keep the lockfile and worktree source. [Bun install](https://bun.com/docs/pm/cli/install).

## 5. Full DCISM hosting and handover

Moving everything on campus makes DCISM responsible for the app runtime and restarts, subdomain and TLS, authentication, private file storage, backups and restore, logging, and incident response. Before presenting it as a university service, confirm who will own the GitHub repository, deployment account, data and backups, and who can grant or revoke staff access. Confirm with DCISM whether transitional use of the current Coolify host or Supabase services is permitted for the intended records and who can approve the production cutover.

Planning references: the school PostgreSQL guide supplied in chat, the existing [hosting and backend transition plan](2026-10-05-school-hosting-and-backend-transition-plan.md), the [reconciliation report](2026-12-02-repository-progress-reconciliation.md), and the local `.agent/workflows/plan.md` and `.agent/workflows/clarify.md`.
