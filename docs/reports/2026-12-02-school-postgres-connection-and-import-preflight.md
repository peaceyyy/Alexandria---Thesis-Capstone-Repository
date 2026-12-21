# DCISM PostgreSQL connection and import preflight

> **Archive note:** Historical connection and import preflight. Current operations are covered by the [SQL ledger](../sql/README.md), [staging runbook](../guides/dcism-staging-deployment-runbook.md), and [pilot plan](../plans/dcism-pilot-plan.md).

**Alexandria `3d3b2c07` is serving staging on DCISM. Live fixture reads, guest browse, the moderator WIP filter, and Supabase sign-in passed. Ordinary-member browse and restart after SSH logout are pending.**

## Source inventory

The existing Supabase project `fwqeevjyglgynaccdiyz` was reachable on 2026-12-02. A read-only count returned zero thesis records, author rows, tag links, file links, cover links, review comments and audit rows. It returned four application profiles, one object in the audited private PDF bucket, and zero cover objects. This is an aggregate inventory. No records or files were exported.

Existing Supabase data can be brought into school PostgreSQL after the target schema is reviewed and the dataset is approved. The current inventory has no thesis records to supply a meaningful first browse test. Use synthetic records for the access rehearsal. Keep the existing profiles and the unlinked PDF in place until their ownership and transfer need are decided.

| Item | Transfer approach |
| --- | --- |
| Repository rows | List the approved app tables and columns, migrate the reviewed target schema, then export a snapshot of the approved rows and load it into scratch. Preserve record IDs and foreign keys. Advance identity sequences after imports that set IDs explicitly. Compare counts, relationships, progress dates, review history, and visibility before promoting data. |
| Profiles and identity | Keep Supabase Auth as the identity provider during the database-only stage if approved. Map a verified Supabase subject to a school profile while keeping role and activation authoritative in one place. Treat any later Auth provider switch as a separate account migration. |
| Files | Database dumps carry file metadata and references. Transfer any approved bytes separately, verify checksums, then reconcile the target paths. Leave the unlinked PDF pending its ownership review. |

Prefer a reviewed export limited to the approved app data. Supabase's CLI can export data and excludes managed schemas such as `auth` and `storage` by default. The school server needs its own equivalents for platform roles, policies, sessions and file delivery where applicable. [Supabase CLI dump reference](https://supabase.com/docs/reference/cli/introduction#supabase-db-dump) · [Supabase backup scope](https://supabase.com/docs/guides/platform/backups).

## Run the connection probe on the school host

Use the existing scratch PostgreSQL database. The earlier Adminer check proved the database and DDL work. This probe checks that a Bun process on DCISM can reach that same database at `localhost:5432`. It creates no tables or files and prints the server version and query result.

1. Open a shell on the **DCISM server** using your school SSH account and the host and port in the supplied PostgreSQL guide. A DB tunnel is for local clients and is unnecessary for this server-side check.
2. Run `bun --version`. If the command is unavailable, record that result and ask whether DCISM permits Bun and a supervised Bun service. Stop there.
3. Review the block below, then paste it together into the school shell with Bash. Use the scratch database's name and user. The supplied guide says they are normally the same. The password prompt is hidden and the variables only live inside the subshell.

```bash
(
  read -r -p 'Scratch PostgreSQL database name: ' ALEXANDRIA_PG_DATABASE || exit 1
  read -r -p 'Scratch PostgreSQL username: ' ALEXANDRIA_PG_USERNAME || exit 1
  read -r -s -p 'Scratch PostgreSQL password: ' ALEXANDRIA_PG_PASSWORD || exit 1
  printf '\n'
  export ALEXANDRIA_PG_DATABASE ALEXANDRIA_PG_USERNAME ALEXANDRIA_PG_PASSWORD

  bun run --no-env-file - <<'BUN'
import { SQL } from "bun";

const database = Bun.env.ALEXANDRIA_PG_DATABASE;
const username = Bun.env.ALEXANDRIA_PG_USERNAME;
const password = Bun.env.ALEXANDRIA_PG_PASSWORD;
if (!database || !username || !password) {
  console.error("Enter the scratch database name, user, and password.");
  process.exit(1);
}

const sql = new SQL({
  adapter: "postgres",
  hostname: "localhost",
  port: 5432,
  database,
  username,
  password,
  max: 1,
  connectionTimeout: 5,
});

try {
  const [result] = await sql`
    SELECT 1::integer AS ok, current_setting('server_version') AS postgres_version
  `;
  console.log(JSON.stringify({ bun: Bun.version, ...result }));
} catch (error) {
  const code = typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : "unknown";
  console.error(`School PostgreSQL connection failed (${code}).`);
  process.exitCode = 1;
} finally {
  await sql.close({ timeout: 5 });
}
BUN
)
```

**Pass:** output includes `"ok":1`, the Bun version, and the PostgreSQL version. Send that output or the error code. Keep the username and password private. A passing probe establishes Bun-to-PostgreSQL connectivity from the host. The dedicated browse login and the full staging application require their own checks.

**Observed 2026-12-02:** The owner ran the probe over SSH on the DCISM host. Bun `1.4.2` returned `"ok":1` from PostgreSQL `17.12 (Debian 17.12-0+deb13u1)`. The query ran against the scratch database at `localhost:5432`.

[Bun SQL options](https://bun.com/docs/runtime/sql) · [Bun stdin execution](https://bun.com/docs/runtime#bun-run-to-pipe-code-from-stdin) · [Bun environment options](https://bun.com/docs/runtime/environment-variables).

## Inventory the scratch database

The owner ran the [read-only school catalog query](../sql/checks/school-postgres/preflight/school-postgres-scratch-inventory.sql) in Adminer. It returned `t` for use of `public`, creation in `public`, and creation of a separate schema. The `public_relations` and `auth_storage_schemas` arrays were empty. Only `plpgsql` was listed as installed.

## Review the first browse schema

The [schema change](../sql/changes/school-postgres-scratch-browse.sql) creates three empty tables under a separate `alexandria_scratch` schema. Their columns and relationships cover the application's browse cards, including author and tag filters. The draft uses built-in PostgreSQL features, revokes `PUBLIC` access, and leaves the existing `public` schema unchanged. Viewer authorization, profile ownership, file storage, and the full submission rules belong to later integration steps.

After approving the SQL, select the confirmed scratch database in Adminer and run the schema change as one block. Then run the [separate read-only postflight](../sql/checks/school-postgres/postflight/school-postgres-scratch-browse-postflight.sql). Expect zero rows in each table, two validated foreign keys, and zero grants to `PUBLIC` on the scratch schema. A successful postflight establishes the schema and its initial state. Guest and member checks need an application path and ordinary sessions.

**Observed in Adminer:** The owner applied the browse schema and the postflight returned zero rows in each table, two validated foreign keys, and zero `PUBLIC` schema grants.

The fixture proposal uses the shared search term `alexandria-qa` on all six records. Each row gets a synthetic contributor and an exclusive tag. The accepted completed card is a browse fixture without real file bytes. File and publication requirements are exercised in the later flow using actual uploaded test assets.

| Title suffix | Year | Review status | Progress | Exclusive tag |
| --- | --- | --- | --- | --- |
| Completed | 2024 | `accepted` | `completed` | `qa-completed` |
| Member WIP | 2025 | `accepted` | `in_progress` | `qa-wip` |
| Pending WIP | 2023 | `for_review` | `in_progress` | `qa-pending` |
| Flagged WIP | 2022 | `flagged` | `in_progress` | `qa-flagged` |
| Trashed | 2021 | `trashed` | `in_progress` | `qa-trash` |
| Unclassified | 2020 | `accepted` | NULL | `qa-unclassified` |

Start with page size one. A guest should see the completed card and a total of one. An active member should see the WIP card first, the completed card on page two, and a total of two. Restricted tags and years should appear only when the associated row is visible to the viewer. Approve fixture inserts separately after the schema postflight. There are no existing thesis rows approved for transfer.

## Import the four profile links

The owner approved importing the existing profiles into the school scratch database. The source aggregate on 2026-12-02 found four active profiles with corresponding Supabase Auth users, comprising one member, two moderators, and one admin. All four Auth records have a confirmed email timestamp. This establishes the recorded status of those accounts. Email delivery and the current callback still need a staging check.

The scratch copy contains the Supabase user UUID, role at export, and active status at export. Keep Supabase Auth and its authoritative app profile in use during this stage. The scratch links support identity matching and reconciliation. They cannot create a login or grant access. Email, name, student number, password hashes, and tokens stay in the source.

1. Review the [profile links table SQL](../sql/changes/school-postgres-scratch-profile-links.sql). In **DCISM Adminer**, select the same scratch database and apply this block. Run the [read-only count check](../sql/checks/school-postgres/postflight/school-postgres-scratch-profile-links-postflight.sql). All results should be zero.
2. In the **Alexandria Supabase SQL Editor**, run the [read-only export query](../sql/checks/supabase/preflight/supabase-profile-link-export.sql). Copy only the value in `school_import_sql`. A NULL result means the source no longer matches the approved four-profile inventory. Stop and recheck the counts in that case.
3. Paste the generated SQL into **DCISM Adminer**, on the same scratch database. Review and run it as one block. It requires an empty destination table and will not overwrite rows. Then run the same [read-only count check](../sql/checks/school-postgres/postflight/school-postgres-scratch-profile-links-postflight.sql). Expect `4` links, `1` active member, `2` active moderators, `1` active admin, and `0` inactive links. Share only those totals.

**Observed in Adminer:** The owner reported `4 / 1 / 2 / 1 / 0` for the five counts above. The scratch import postflight passed. Login and authorization continue to depend on the current Supabase session and profile.

## Connect a staging backend to scratch

1. In **DCISM Adminer**, select the same scratch database and run the [read-only grant preflight](../sql/checks/school-postgres/preflight/school-postgres-scratch-browse-login.sql). The current owner can apply the follow-up grant if both grant checks return true. Role creation is a separate campus provisioning decision, even if PostgreSQL reports that the account can create cluster roles.
2. Ask DCISM for a separate staging database login that can connect only where campus policy allows and has no ownership or administrative powers. Confirm the exact role name and whether the staging service can run on the school host. For a direct connection from Coolify, ask DCISM for the approved private hostname, port, and TLS requirements. The existing `localhost:5432` proof was run on the school server.
3. Once the role and route are confirmed, review the [draft scratch grants](../sql/school-postgres/grant-scratch-browse-login.sql). Replace the placeholder with the approved login. Run it as the schema owner through Adminer. It grants schema usage and read access to the three browse tables. Do not use the schema owner or give the browse login access to `profile_links`.
4. Run the [role postflight](../sql/checks/school-postgres/postflight/school-postgres-scratch-browse-login.sql) with the same login name. Expect `t / t / t / t / f / f / f`. Stop if it has write access or access to profile links. Then use the dedicated login to run a read-only connection probe from the *actual staging runtime*. If the role grant needs to be reversed, revoke its `SELECT` grants on the three named tables and its `USAGE` on `alexandria_scratch`, and rerun the privilege check. Preserve the role itself and all existing rows.

Put the school connection secret only in the server process that talks to PostgreSQL. If using a school HTTPS service, that process uses `localhost:5432` and Coolify receives the service URL. If using a campus-approved direct route, Coolify uses the private database host and campus TLS settings. Confirm the route before changing deployment settings. Keep the Supabase URL, Auth, and Storage configuration in place during this slice.

The current browse service calls Supabase PostgREST. A separate app change must route one staging browse query to school PostgreSQL or the school API. Resolve the viewer through the trusted Supabase session and current active profile, and apply visibility before filters and counts. The browse login is a server credential. PostgreSQL grants alone do not establish guest or member access.

**Observed in Adminer:** The owner reported `t / f / t / t` for ownership, cluster role creation, schema usage grant, and browse SELECT grant. A separate PostgreSQL login is required. The scratch schema owner can apply the narrow grants once that login is qualified.

The DCISM database panel had no separate login control. The self-service route below uses the login assigned to a second database. After the grants and catalog postflight, authenticate with the qualified login and run the [read-only query](../sql/checks/school-postgres/postflight/school-postgres-scratch-browse-runtime.sql) in `psql` from the DCISM SSH session. With the current fixtures, expect both role checks true, six rows in each browse table, and `can_read_profile_links = false`. Report only counts and booleans. This confirms reads through the login from the school host. The staging app must still prove that it uses the credential and applies the expected visibility rules.

The follow-up SSH check confirmed that the existing school login can read all three tables. It also confirmed that this login can create schema objects and write records. Use it for manual checks and grants only. The first browse adapter can be implemented and reviewed while the dedicated staging login is being arranged.

### Qualify the dedicated login before granting access

Use a login provisioned by DCISM for the scratch staging app. If the school panel provides a second PostgreSQL database with its own login, reuse that login for this target only if DCISM permits it to connect to the existing scratch database. Creating a second database alone does not prove that its login can access this one. The current account cannot create cluster roles.

For the self-service route, create a second, empty PostgreSQL database in the DCISM panel if a slot is available. Keep the existing scratch database as the destination. In your existing SSH session, try the empty database's assigned PostgreSQL username and password against the scratch database. Use the panel's full assigned username in the command. `-W` prompts for the password locally.

```bash
psql -X -h localhost -p 5432 -U '<new-panel-postgresql-username>' \
  -d '<existing-alexandria-scratch-database>' -W -v ON_ERROR_STOP=1 -c 'SELECT 1 AS ok;'
```

An `ok` value of `1` confirms that this login can reach the existing scratch database from the school host. Continue with the candidate privilege check below before granting browse access. If the panel has no available slot or the connection fails, record the panel message or PostgreSQL error without credentials. A catalog `CONNECT` result and the server's authentication rules are separate checks. [PostgreSQL client authentication](https://www.postgresql.org/docs/17/auth-pg-hba-conf.html) · [PostgreSQL privileges](https://www.postgresql.org/docs/17/ddl-priv.html).

1. In the existing scratch database, run the [candidate login preflight](../sql/checks/school-postgres/preflight/school-postgres-scratch-browse-login-candidate.sql), replacing the placeholder with the approved login name. Expect `t / t / t / f / f / f / f / f`. Report only the booleans. If the candidate is missing, cannot connect, has elevated rights, or can already read the profile links, resolve that before applying a grant.
2. Confirm that `SELECT 1` succeeded from the school shell using the same login. Use the command above or the Bun probe if `psql` is unavailable.
3. Use the reviewed grant and postflight from the preceding section, then confirm read access from the staging runtime. Keep the browse credential in staging server configuration. The database work can proceed independently of the application adapter.

**Observed 2026-12-04:** The supplied candidate exists, has catalog login and connection privileges, and has no reported cluster admin flags. The candidate owns or is a member of an owner role and can create objects in `alexandria_scratch`. The write and profile access fields were blank in the pasted output. The reported ownership and creation privileges already disqualify this candidate from the dedicated browse role.

**Observed 2026-12-05:** The owner ran `SELECT 1 AS ok` over SSH with the login assigned to the new empty PostgreSQL database. It returned `1` against the existing Alexandria scratch database on `localhost:5432`. The Adminer candidate preflight returned `t / t / t / f / f / f / f / f`.

**Grant postflight:** The owner reported `t / t / t / t / f / f / f`. The login can connect, use `alexandria_scratch`, and read all three browse tables. The catalog showed no scratch create or browse write privileges and no access to `profile_links`.

**DCISM shell postflight:** The owner reported `t / t / 6 / 6 / 6 / f` when connecting with the dedicated login. The connection ran as that non-owner role, read six rows from each browse table, and had no read access to `profile_links`. This completes the database checks for staging configuration. The full Next.js app and its Supabase sessions still need verification.

### Rehearse without campus provisioning

The owner asked to proceed without assuming DCISM support can issue a login. In **DCISM Adminer**, use the existing database owner to run the [read-only synthetic browse preview](../sql/checks/school-postgres/preflight/school-postgres-synthetic-browse-preview.sql). The six fixture rows exist only inside the SELECT. Expect one completed result for the guest and inactive profile case. Expect two for the active member, with the WIP card first at page size one. This checks the intended ordering and scope on the school engine. The app adapter, Supabase session, and real reads from the scratch tables still need verification.

**Observed 2026-12-04:** Adminer returned guest `1`, active member `2`, and inactive or missing profile `1`. The active member saw WIP first and the completed record second. Guest and inactive viewers saw only the completed tag and year. This was a SQL rehearsal with inline data and simulated viewer scope. No fixture rows were written.

If the school panel can provision another PostgreSQL database login and campus policy permits using that login on the existing scratch database, use the candidate check above and authenticate from the school shell before granting access. The name must be the PostgreSQL username displayed in the panel. The Adminer lookup does not require signing in as that candidate. An Alexandria or campus email identifies the app user, while the school SSH account opens the server shell.

If a separate login is unavailable, continue with manual school SQL and review the adapter independently. For a full rehearsal without campus provisioning, use a PostgreSQL instance you administer with synthetic records and a dedicated login. Plan that rehearsal with the implementation owner because the current adapter uses a fixed DCISM staging hostname. Keep the existing owner credential for Adminer or the interactive school-shell probe.

### Test the real scratch tables through SSH

Docker is optional. For the next PostgreSQL check, connect from the school shell to the scratch database with your existing manual account. Run the [read-only browse query](../sql/checks/school-postgres/postflight/school-postgres-scratch-browse-query-smoke.sql) by pasting it into `psql`. Adminer can run the same block.

```bash
psql -X -h localhost -p 5432 -U '<postgresql-username>' -d '<scratch-db-name>' -W -v ON_ERROR_STOP=1
```

The check mirrors the unfiltered browse scope and ordering, reads the three actual scratch tables, and returns counts. Before fixture approval and loading, an empty scratch database should show zero results for both viewers. Then the same check should show one guest result and two active member results. It does not verify Supabase sessions or the application's PostgreSQL driver.

**Observed 2026-12-04:** Both scopes returned `0 / f / 0 / 0` for visible total, first page present, first page author count, and first page tag count. The query reached the school browse tables with no visible cards. This was the empty baseline.

### Load the synthetic browse fixtures after review

Review the [draft six-record seed](../sql/school-postgres/seed-scratch-browse-fixtures.sql) against the fixture table above. It requires all three browse tables to be empty. It inserts one synthetic contributor and one exclusive tag per card. It neither imports profiles nor creates assets. If approved, apply it manually to the confirmed DCISM scratch database in one block.

In a separate query, run the [fixture postflight](../sql/checks/school-postgres/postflight/school-postgres-scratch-browse-fixtures.sql) and check the six titles, states, and tags. Rerun the [ordinary browse SQL probe](../sql/checks/school-postgres/postflight/school-postgres-scratch-browse-query-smoke.sql) for the simulated guest and member scopes. Expect `1 / t / 1 / 1` and `2 / t / 1 / 1`, respectively. Track the fixture records for any later cleanup. The Migration Backend conversation owns application implementation and verification.

**Observed 2026-12-04:** Adminer reported `6 / 6 / 6` for inserted theses, authors, and tags. The read-only postflight showed all six expected titles and states, with one author per record. The pasted cell for the unclassified tag was clipped, so the full spelling of that tag was not confirmed from the output.

**Browse probe with stored fixtures:** The owner reported `1 / t / 1 / 1` for the guest and `2 / t / 1 / 1` for the active member. Both match the expected total and the first-page author and tag counts. The query ran on the stored scratch fixtures with simulated viewer scopes. The open checks are read access through the dedicated login, the app adapter, and ordinary Supabase sessions on staging.

Alexandria's Next.js server can query PostgreSQL directly when it runs on DCISM, using the reviewed server adapter and a dedicated browse role. The browser calls the app over HTTPS. The DCISM service holds the database credential, resolves the current Supabase session, and applies visibility before returning results. A local SSH tunnel is useful for development and diagnostics if the school permits it. It does not grant database privileges or replace a supported route for a hosted app.

### Optional local database

Use a disposable local PostgreSQL 17 database with the existing scratch table layout and the six synthetic browse fixtures. Give the app a separate login with read access to the three browse tables. The imported school profile links are unnecessary for this rehearsal. Supabase still resolves the app session and active profile.

If you choose Docker as the local PostgreSQL host, open Docker Desktop and check it from your own PowerShell. The Codex shell could not contact the engine:

```powershell
docker info --format '{{.ServerVersion}}'
```

If it prints a version, confirm the local database can bind to loopback on port `5432` before starting it. The current adapter uses that port and only activates for the DCISM staging hostname, so coordinate an explicit local verification path with Migration Backend while preserving the deployment gate. The expected app result is one visible record for a guest and two for an active member. Review the local setup and fixture manifest before writes or starting any verification.

## Rehearse the full app on DCISM

The preferred rehearsal is the existing dynamic Next.js app and scratch PostgreSQL together on DCISM. This keeps the database connection local to the school host, with Supabase still providing the existing Auth flow during the rehearsal. Keep the current public deployment available during the trial.

The owner reported these results from disposable probes on the DCISM Custom app:

| Check | Reported result |
| --- | --- |
| Apache HTTPS proxy | [Alexandria staging](https://alexandria-staging.dcism.org/) returned the expected message from Bun listening at `127.0.0.1:20348`. |
| Original `Host` header | The owner reported `{"host":"alexandria-staging.dcism.org","preserved":true}` from the disposable Bun probe through staging HTTPS. The value matches the browse adapter's hostname requirement. |
| Dynamic Next.js route | Bun `1.4.2`, Next.js `16.2.9`, React and React DOM `19.2.4`. A production build marked `/` dynamic and the server-rendered page loaded over staging HTTPS on port `20348`. |

1. Review the opt-in browse adapter on `school-postgres-migration` in Migration Backend. The adapter uses the current Supabase profile for viewer scope. The default `getTheses` path uses Supabase PostgREST. Migration Backend reported that the adapter is ready for review. After reviewing it, use `Human review approved; run verification.` in that conversation to authorize its checks.
2. Prepare a reviewed staging build from `school-postgres-migration` with server-only connection settings for the dedicated login. Before transferring it, record the exact reviewed version and choose a private staging remote or a reviewed source bundle.
3. After deployment approval, stop the disposable probe if it is still running and start the staging build on `127.0.0.1:20348`. Confirm the supported restart procedure before leaving staging running unattended.

Use the original scratch database as `DCISM_POSTGRES_BROWSE_DATABASE` and the dedicated read-only login as `DCISM_POSTGRES_BROWSE_USER`. Set `DCISM_POSTGRES_BROWSE_PASSWORD` only in the staging server environment. Keep `DCISM_POSTGRES_BROWSE_ENABLED` off until the approved staging deployment is ready to exercise browse. The server uses `localhost:5432` and the existing Supabase configuration for authentication and profiles.

### Check browse with real sessions

Once the approved staging build is serving the school browse adapter, open [the fixture search](https://alexandria-staging.dcism.org/home?q=alexandria-qa) manually in each session. The six synthetic fixtures are already in the scratch database.

| Session | Fixture search | [Search with the `qa-wip` tag](https://alexandria-staging.dcism.org/home?q=alexandria-qa&tag=qa-wip) |
| --- | --- | --- |
| Signed-out guest | One card, `alexandria-qa Completed` (`qa-completed`). | Zero cards and no load error. |
| Signed in as an active member | Two cards in order, `alexandria-qa Member WIP` (`qa-wip`) and `alexandria-qa Completed` (`qa-completed`). | One card, `alexandria-qa Member WIP`. |

Check that each visible card shows its synthetic author and tag. Report the result titles and counts for each session, or the load error shown. These checks establish the staging browse flow through the database adapter and ordinary Supabase sessions. Record the results here after the manual run.

**Observed on DCISM staging:** Alexandria at commit `3d3b2c07` built and started on Bun 1.4.2 at `127.0.0.1:20348`. The owner checked browse through staging HTTPS with the dedicated read-only login and Supabase sessions.

| Session and check | Observed result |
| --- | --- |
| Guest, fixture search | One card, `alexandria-qa Completed`, with its synthetic author and `qa-completed` tag. HTTP 200 with no load error. |
| Guest, `qa-wip` filter | Zero cards. HTTP 200 with no load error. |
| Signed in, general browse | Two cards in order, `alexandria-qa Member WIP` and `alexandria-qa Completed`, with their synthetic authors and tags. The owner also reported successful admin sign-in. |
| Moderator, `qa-wip` filter | One card, `alexandria-qa Member WIP`, with its synthetic author and `qa-wip` tag. |
| Ordinary member, both searches | Explicit role and results pending. |
| Staging restart after SSH logout | Pending. The successful browse run establishes that staging served requests during the test session. |

These checks confirm the application's live read path to DCISM scratch PostgreSQL. Process supervision after logout or reboot, thesis details, PDF and cover delivery, and submission and review still need their own checks.

## Email and private files

- Supabase Auth supports email and password with confirmation as well as passwordless magic links and email codes. Production delivery needs an approved SMTP provider and correctly configured redirects. Verified email establishes mailbox control. Alexandria still needs the approved roster and active profile to grant member access. If Auth moves to DCISM later, verify a school-approved identity flow, email delivery, and callbacks in staging before moving accounts. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp).
- The owner's screenshots show the Email provider, **Confirm email**, and magic links/email OTP switched on. For delivery, close the Email provider panel and open **Authentication → Notifications → Emails → SMTP Settings**. For redirects, use **Authentication → Configuration → URL Configuration**, below **Multi-Factor**. Check the Site URL and allowlist against the approved app callback. Record only settings and readiness. An approved test inbox can later prove delivery, callback, and that an active admitted profile is required. Ask the DCISM deployment owner whether a campus-hosted app may use Supabase Auth for student accounts and email verification, and whether the school requires a particular mail sender or identity service. [Supabase SMTP navigation](https://supabase.com/docs/guides/deployment/going-into-prod) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
- The owner identified [the Coolify-hosted Alexandria site](https://dcism-alexandria.gdgoc.tech/) as the current frontend. The proposed **Site URL** is `https://dcism-alexandria.gdgoc.tech`. Add only explicit redirect targets requested by a deployed Auth flow. The existing signup code inspected in this worktree uses the Site URL fallback. [Redirect URL behavior](https://supabase.com/docs/guides/auth/redirect-urls).
- If Resend is the approved sender, verify the sending domain with its DNS owner. In [Resend API Keys](https://resend.com/api-keys), create a key named `Alexandria Supabase Auth` with **Sending access** scoped to that domain. Enter the key directly in the Supabase SMTP password field. Use `smtp.resend.com`, port `465`, username `resend`, and a sender address on the verified domain. [Resend key permissions](https://resend.com/changelog/new-api-key-permissions) · [Resend SMTP settings](https://resend.com/changelog/smtp-service).
- Previously hosting images on Apache is useful evidence for file storage. The database engine is independent of how Apache serves files. For Alexandria, confirm a writable directory outside the public web root and backups. Use a harmless file to check that the application can read it and serve it to an allowed viewer, while a guest cannot retrieve a WIP file through the app path or a direct Apache URL.

A web hosting move can keep the existing sender if the verified sending domain and delivery account remain approved. When the public app URL changes, update Supabase's Site URL and any explicit callback URLs. A move to a new email sender domain requires separate verification and sender credentials. [Resend domain verification](https://resend.com/changelog/domain-verification-events) · [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls).

## What is ready to test

| Check | Readiness and expected result |
| --- | --- |
| Existing sign-in | The owner reported completing the dashboard setup. Manually sign in and out of the current Coolify app with an existing approved profile. Refresh once after signing in to confirm the session persists. Record the expected role and outcome. |
| Email delivery and confirmation | Use an approved test inbox in staging. The confirmation message should arrive from the configured sender, the link should land on the expected app host, and the confirmed account should be able to sign in. Existing confirmed profiles can verify sign-in. They do not exercise receipt of a new confirmation email. Automatic session creation follows the deployed callback implementation. |
| Scratch browse behavior | The stored fixture query passed with one guest result and two active member results. Both first cards had one author and one tag. Ordinary sessions are required to establish application access rules. |
| End-to-end school staging | The live browse adapter read the scratch fixtures through the dedicated login. Guest and moderator results are recorded above. Complete the ordinary-member searches and confirm staging can restart after SSH logout. |

See the [database migration plan](2026-12-02-school-postgres-data-migration-plan.md) for the approved access behavior and later cutover sequence.
