# Alexandria documentation

Start with the [product requirements](product-requirements.md), [glossary](glossary.md), and [design guide](design-guide.md). Use decisions for the current product rules, plans for upcoming work, and guides for operational procedures.

## Current decisions

- [Repository access and progress](decisions/repository-access-and-progress-policy.md)
- [School review, roles and approval](decisions/school-review-role-and-approval-policy.md)
- [User management ownership](decisions/user-management-ownership.md)

The staging public-release model and the production/legacy contract coexist. Check the applicable environment before using a policy or implementation plan.

## Plans

Plans are kept in one flat directory. Each plan states what remains to be done or approved.

| Topic                                | Plan                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Pilot reliability and archive import | [DCISM pilot](plans/dcism-pilot-plan.md)                                                                 |
| Study access and public release      | [Study public release](plans/study-public-release-plan.md)                                               |
| Staff dashboard data and activity    | [School PostgreSQL admin dashboard and activity](plans/school-postgres-admin-dashboard-activity-plan.md) |
| Capstone links and thesis media      | [Capstone deployment and teaser workflow](plans/capstone-deployment-and-teaser-workflow-plan.md)         |
| Repository growth                    | [My Submissions and catalog scaling](plans/my-submissions-and-catalog-scaling-plan.md)                   |
| Staff demonstration                  | [Staff demo templates](plans/staff-demo-templates-plan.md)                                               |
| Interface readiness                  | [UI/UX production readiness](plans/ui-ux-production-readiness-plan.md)                                   |

## Guides

| Task                                    | Guide                                                                            |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| Develop locally against staging         | [Local frontend over an SSH tunnel](guides/local-frontend-ssh-tunnel-backend.md) |
| Manage staging deployment               | [DCISM staging deployment runbook](guides/dcism-staging-deployment-runbook.md)   |
| Manage production cutover               | [DCISM production cutover runbook](guides/dcism-production-cutover-runbook.md)   |
| Pull, rebuild, and restart quickly      | [DCISM quick deploy and restart runbook](guides/dcism-quick-restart-runbook.md)  |
| Migrate records and PDFs between DBs    | [DCISM record and PDF migration runbook](guides/dcism-record-migration-runbook.md) |
| Verify repository access after approval | [Repository access verification](guides/repository-access-verification.md)       |
| Inspect database changes and checks     | [SQL ledger](sql/README.md)                                                      |

## Handoffs and historical reports

- [Handoffs](handoffs/) record the context, outstanding work and constraints for transferring a task.
- [Reports](reports/) are the chronological archive of audits, implementation records, and superseded or deferred proposals. Use their dates and status notes to interpret the historical evidence.
- [Original product proposal](reports/2026-06-24-original-product-requirements.md) preserves the initial June 2026 requirements.

Selected historical records by topic:

| Topic          | Reports                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public release | [Downstream audit](reports/2026-12-22-study-public-release-ux-audit.md) · [Completed remediation plan](reports/2026-12-22-study-public-release-remediation.md)                                                                                                                                                                                          |
| Migration      | [Supabase access audit](reports/2026-12-01-alexandria-supabase-access-audit.md) · [Initial PostgreSQL migration](reports/2026-12-02-school-postgres-data-migration-plan.md) · [Deferred identity migration](reports/2026-12-14-deferred-school-postgres-user-management-plan.md)                                                                        |
| Frontend       | [Discovery audit](reports/2026-07-25-repository-discovery-ui-audit.md) · [UI/UX audit](reports/2026-07-28-ui-ux-audit.md) · [State inventory](reports/2026-09-20-route-state-inventory.md) · [Component unification](reports/2026-09-20-component-unification-audit.md) · [Motion and loading](reports/2026-12-21-motion-and-loading-implementation.md) |
| Security       | [Supabase security advisor baseline](reports/2026-07-27-supabase-security-advisor-baseline.md)                                                                                                                                                                                                                                                          |

## Naming and organization

- Use lowercase kebab-case for human-authored Markdown filenames, such as `study-public-release-plan.md`. Repository entry points may use the conventional `README.md` name.
- Every report and handoff begins with its documented date in ISO format, `YYYY-MM-DD`, followed by a concise descriptive slug. For historical reports lacking a date, use the earliest recorded Git date or the dated companion report for the same work.
- Keep living decisions, guides, and plans at stable descriptive paths. Put decision date and status in the document when known. Reserve reports for historical material and annotate superseded proposals with a link to their successor.
- Prefer a document per coherent decision, guide or plan. Use sections for closely related work; do not create subdirectories within `plans/`.
- Link to the canonical document using relative Markdown paths instead of duplicating policy text.
- Follow the existing [SQL ledger](sql/README.md) for schema scripts, migration artifacts, and checks. SQL filenames and directory structure follow their operational conventions.

Code and SQL verification require the explicit human review approval laid out in the repository workflow. Browser/E2E testing and deployment have their own approval boundaries.
