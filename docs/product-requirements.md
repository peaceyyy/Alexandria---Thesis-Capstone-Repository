# Alexandria product requirements

Alexandria is a repository for the Department of Computer Information Science and Mathematics (DCISM). It preserves departmental theses and capstones, supports research discovery and helps students build on previous work through abstracts, recommendations, lessons learned, and related studies.

This is the current requirements overview. The [original project proposal](reports/2026-06-24-original-product-requirements.md) is preserved for historical context. The [glossary](glossary.md) defines the terminology and stored values.

## Users and access

- Guests discover and read studies cleared for public access.
- Approved students, alumni, and faculty can browse the accepted University-only collection, open eligible study PDFs, and contribute their own studies.
- Members can track their submissions and correct flagged work within their ownership scope.
- Moderators review submissions from other users and provide feedback. Administrators manage repository acceptance, metadata, removal and accounts.

The [repository access policy](decisions/repository-access-and-progress-policy.md) and [school review policy](decisions/school-review-role-and-approval-policy.md) are authoritative for permissions. The new public-release policy applies to staging, with production and legacy Supabase following their previous contract until reviewed migration.

## Repository and discovery

- Support theses and capstones classified by CS, IT, or IS, with controlled research areas and flexible tags.
- Show study type, progress, title, contributors, advisers, abstract, applicable academic dates, publication or deployment metadata, recommendations, lessons learned, and the primary study PDF as appropriate to the record.
- Provide search by title, abstract, contributor and tag with URL-backed facets, consistent visibility-scoped results, counts and pagination.
- Preserve origin filters when returning from thesis detail. Provide a focused, accessible reading and download experience and relevant related studies.

## Submission and review

- Accept metadata and a PDF through the contribution flow, with server validation and ownership checks.
- Keep academic progress independent of repository review status. Work in progress follows an approved proposal. Completed follows the final departmental defense.
- On staging, staff must explicitly verify release requirements before a completed study becomes Public. Theses require actual conference presentation, capstones require deployment verification, and formal journal publication remains optional.
- Support feedback, flagged corrections, resubmission, authorized staff approval and edits, PDF replacement, and auditable public release/withdrawal where the public-release model is enabled.
- Preserve role and activity audit history and use administrative removal rather than ordinary hard deletion.

## Backend and operation

Supabase Auth and `public.users` supply authentication, profile, role and deactivation information. DCISM PostgreSQL holds school-backed thesis and review data, with private local PDF storage. See the [identity ownership decision](decisions/user-management-ownership.md), [staging runbook](guides/dcism-staging-deployment-runbook.md), and [production runbook](guides/dcism-production-cutover-runbook.md).

Protect restricted records and files at each server entry point, including metadata, search counts and downloads. Keep database access least-privilege, avoid exposing credentials and private files, and make backups and recovery part of deployment readiness. The [pilot plan](plans/dcism-pilot-plan.md) records outstanding reliability, archive-import and sign-off work.

## Design

Use the [design guide](design-guide.md) for shared UI patterns, tokens, responsive behavior and accessibility. The [public-release plan](plans/study-public-release-plan.md) tracks the remaining staging acceptance and rollout gates.

