# Alexandria DCISM production cutover

Prepared 2026-12-05. Production deployment is pending full-app staging sign-off and explicit production deployment approval. This cutover moves the Next.js runtime to DCISM. The existing Supabase project continues to own Auth, active profiles, repository data, and Storage.

## Rehearse the full app on DCISM

Start with the [staging rehearsal](https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository/blob/3d3b2c07bea89e62de5993d4f74ac27b5f005a9f/docs/plans/school-postgres-connection-and-import-preflight.md#rehearse-the-full-app-on-dcism) and the current worktree's guest and member fixture instructions. The Migration Backend handoff records a disposable dynamic Next.js route on Bun `1.4.2` at `https://alexandria-staging.dcism.org`. Apache forwarded HTTPS to `127.0.0.1:20348`, and Bun saw `Host: alexandria-staging.dcism.org`. That is the staging proxy evidence. Full-app behavior and process recovery still need a sign-off record.

| Staging check | Evidence to attach |
| --- | --- |
| Scratch browse with the dedicated read-only login | Record the deployed SHA and results for `/home?q=alexandria-qa`. A guest sees one completed card and zero with `tag=qa-wip`. An active member sees two cards and one with that tag. Confirm the expected synthetic author and tag on visible cards. |
| Supabase-backed browse with the production candidate | Rehearse the exact candidate SHA on DCISM with `DCISM_POSTGRES_BROWSE_ENABLED=false`. Open a known accepted completed record as a guest and verify accepted WIP visibility with an approved active member. Record sign-in, refresh, sign-out, and the [private-file results](#email-and-private-files). Use the same backend project and deployment settings planned for production, and use approved fixtures or existing approved reference records. |
| Process lifecycle | Show that the full app remains reachable after SSH logout. Record the service restart and log procedure. Show boot recovery after a DCISM-approved maintenance event, or record the supported manual recovery procedure and get its recovery time explicitly accepted by the deployment owner. |

Keep the two browse results separate. The scratch checks exercise the school database adapter with Supabase sessions. The Supabase-backed rehearsal covers the production data path, including details and file links. Record each result with the date, app URL, SHA, relevant backend mode, expected and actual outcomes, and sign-off owner.

## Production release record

| Item | Evidence or status |
| --- | --- |
| Staging candidate reviewed in Migration Backend | [`3d3b2c07bea89e62de5993d4f74ac27b5f005a9f`](https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository/commit/3d3b2c07bea89e62de5993d4f74ac27b5f005a9f) on `school-postgres-migration`. Migration Backend reported 11 passing tests, successful type-check, lint with one existing warning, and a successful build and local start on Bun `1.4.2`. |
| Reviewed production release | Pending. Record the full SHA, source or immutable artifact, Bun version, dependency install procedure, staging evidence, and reviewer. Deploy that exact release, including any separately reviewed changes needed for the Supabase-backed path. |
| Official hostname | `alexandria.dcism.org` is proposed. Record the approved hostname and its assignment in the DCISM control panel. [DCISM subdomain guide](https://tutorial.dcism.org/subdomains.html) |
| Production Custom app and loopback port | Pending. Record the separate Custom app entry and the DCISM-assigned port. Pin Next.js to `127.0.0.1` and that port. |
| Production HTTPS and original `Host` | Pending. Record the working hostname and valid certificate, HTTP-to-HTTPS redirect, and proxy evidence that Next.js receives the original production `Host` and the HTTPS scheme. Exercise a real sign-in form through the proxy. |
| Bun supervision | Pending. Record the approved service mechanism, process owner, absolute Bun path, working directory, service name, restart and boot recovery behavior, and log location. The DCISM tutorial documents PM2 crash restart and manual restart after reboot for its account setup. Ask DCISM which boot recovery it supports for this service. [DCISM hosting guide](https://tutorial.dcism.org/vitenext.html#run-and-persist-with-pm2) |
| Cutover and rollback owners | Pending. Record who can operate the DCISM app, Supabase Auth settings, and Coolify, along with the cutover window and rollback decision owner. |

### Build and server environment

Run the dynamic Next.js production build from `Alexandria/` in a private release directory outside Apache's public web root. Pin the dependency install process used in staging. After approval, the DCISM supervisor should run the package's `start` script via Bun with `--hostname 127.0.0.1` and `--port` set to the approved Custom app port. Keep the production service environment separate from staging and record its protected location and owner. [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting) · [Next.js start options](https://nextjs.org/docs/app/api-reference/cli/next#next-start-options)

| Setting | Production value or source |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Use the existing Alexandria project's URL and browser-safe key at build time and in the app environment. Confirm the project reference against the current Coolify release. The access audit recorded `fwqeevjyglgynaccdiyz`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Load the matching project's service-role key from the protected production server environment. The app uses it for server-side access, including signed file URLs. Record only the secret reference and owner. |
| `DCISM_POSTGRES_BROWSE_ENABLED` | `false` on production and during the Supabase-backed rehearsal. |
| `DCISM_POSTGRES_BROWSE_DATABASE`, `DCISM_POSTGRES_BROWSE_USER`, `DCISM_POSTGRES_BROWSE_PASSWORD` | Leave unset on production. Store the dedicated read-only login in staging only. The adapter also checks the original `Host` against `alexandria-staging.dcism.org`. |

Keep secret values, session cookies, Auth links, and signed Storage URLs out of the release record and deployment logs. Production PostgreSQL requires a separate reviewed cutover covering data movement, access, and recovery. See the [school PostgreSQL migration plan](https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository/blob/3d3b2c07bea89e62de5993d4f74ac27b5f005a9f/docs/plans/school-postgres-data-migration-plan.md).

## Email and private files

Use the [staging runbook's email and private-file section](https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository/blob/3d3b2c07bea89e62de5993d4f74ac27b5f005a9f/docs/plans/school-postgres-connection-and-import-preflight.md#email-and-private-files) for the starting settings. Confirm DCISM approval to use the existing Supabase Auth and mail sender for student accounts. In Supabase, record the actual current **Site URL**, redirect entries, destination used by each enabled email template or staff-issued flow, and approved sender and delivery readiness. Capture the URL settings in a rollback snapshot before changing them. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

The staging candidate's signup passes no `emailRedirectTo`, so its confirmation link uses the project's Site URL fallback with the standard template. Check the live template for any override. The shared project's fallback also serves the public deployment during staging. Rehearse delivery with an approved test inbox under the existing settings and record where the link lands. At the approved cutover, set the Site URL to `https://<approved-hostname>` and add the exact redirect targets required by enabled flows. Repeat the confirmation flow on the new host and check that a confirmed account still needs an active Alexandria profile for member access. Exercise other email flows only if the deployed app or staff uses them. Expect users moving between the two domains to sign in again. [Signup source](https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository/blob/3d3b2c07bea89e62de5993d4f74ac27b5f005a9f/Alexandria/lib/services/auth-service.ts#L36) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

Keep PDFs and covers in the existing Supabase Storage buckets. On known reference records, verify that a guest can open an accepted completed PDF and that an approved active member can open an accepted WIP PDF and its available cover. From a guest session, request the same WIP detail and file or cover routes directly. They must withhold restricted content and signed redirects. Confirm the same WIP objects have no unsigned public Storage path. Check effective access through the Supabase Data API and legacy RPCs as well. The December 1 audit flagged broader guest metadata visibility and older submission and review contracts. Record current evidence for the features in the release before relying on the app checks, and keep backend reconciliation in its own reviewed change. [Supabase access audit](../reports/2026-12-01-alexandria-supabase-access-audit.md) · [Repository access checks](https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository/blob/3d3b2c07bea89e62de5993d4f74ac27b5f005a9f/docs/repository-access-manual-verification.md#4-related-records-and-direct-links)

## Approved cutover

1. Close the staging checks and pin the production release record. Obtain explicit production deployment approval before provisioning or deploying the production app or editing shared Supabase Auth settings. If further code verification is needed, wait for `Human review approved; run verification.` Browser automation and E2E require separate approval.
2. Confirm the existing Coolify deployment at `https://dcism-alexandria.gdgoc.tech/` is healthy and retain its deployed artifact, domain, and service configuration. Record the current Supabase URL settings before editing them. Keep Coolify serving traffic through the agreed rollback window.
3. Bring up the approved release behind the production Custom app. Confirm HTTPS, forwarding and process supervision. Check guest browse, approved-member sign-in and refresh, and private file access through the production proxy before directing users to the new address.
4. Make the approved Supabase Site URL and redirect updates. Confirm email delivery and link landing on the official hostname, then publish the new app URL. Record the applied settings and the outcomes, and watch DCISM logs for proxy, auth, and Storage failures during the cutover window.

## Rollback

Roll back if the new app is persistently unavailable or fails sign-in, email confirmation, or restricted file access. Stop directing users to the DCISM URL and restore Coolify as the public entry point. If the new endpoint is serving restricted content incorrectly, have the DCISM owner take its route out of service. Restore the captured Supabase Site URL and redirect settings, then confirm Coolify browse, sign-in and a fresh Auth email link. Both web deployments use the same Supabase backend. Repository records and Storage objects stay in that project throughout the hosting rollback.
