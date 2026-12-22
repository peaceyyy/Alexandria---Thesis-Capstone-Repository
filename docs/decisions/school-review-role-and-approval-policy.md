# School Review Role and Approval Policy

**Status:** Approved school review direction. Updated to reflect the staging public-release workflow agreed in December 2026.

## Purpose

Defines school-backed review, corrections and acceptance. Public release is a separate staff action on staging. See the [repository access policy](repository-access-and-progress-policy.md) and [glossary](../glossary.md) for the academic and access vocabulary.

## Role Matrix

| Role | Submit & own corrections | Review queue & comments | Review status decisions & direct edits | User management |
| --- | --- | --- | --- | --- |
| **Member** | Submit (`for_review`), edit/replace PDF, and resubmit own `flagged` work | None | None | None |
| **Moderator** | Submit (`for_review`), edit/replace PDF, and resubmit own `flagged` work as owner | View active queue (excluding `trashed`) and leave field-level comments on **other** users' submissions to escalate to admins | None (cannot approve, flag, trash, restore, direct-edit metadata, or replace assets) | None |
| **Admin** | Submit (automatically `accepted` on staging; `for_review` on production), edit/replace PDF, and direct-accept (including own submissions) | Full queue (including `trashed`) and field comments | Accept, flag, trash, restore, and direct-edit metadata/assets | Add, edit, and deactivate users |

## Staging public release

- New administrator uploads enter `accepted` directly after the same submission validation. Record the automatic self-approval in the submission audit. These studies have University-only access until an authorized staff member makes an eligible Completed record Public.
- Moderators and administrators may make an eligible accepted Completed study Public or withdraw its public access under the public-release policy.
- Moderators may not release their own studies. Administrator self-release is currently audited with `selfReleased: true`, pending final department policy confirmation.
- The release action verifies academic milestones, thesis conference presentation or capstone deployment, primary PDF availability and permission to share. Record approval or withdrawal and its actor in the same transaction.
- The production and legacy Supabase review/access rules remain in effect until the public-release migration is separately approved for those environments.

## Guardrails

1. **No moderator self-review:** Moderators are blocked from adding review comments on their own submissions (`submitted_by_user_id === reviewer.id`); another moderator or an admin must review them.
2. **Owner corrections are ownership-scoped:** Any submission owner (`submitted_by_user_id === user.id`, whether `member` or `moderator`) may edit, replace the PDF, and resubmit their own `flagged` submission.
3. **No validation bypass for admin acceptance:** Direct acceptance by an admin (including self-approval) must pass the same environment-specific progress, date, metadata and PDF checks as every other submission. Staging applies additional evidence checks for public release.
4. **Explicit audit trail:** Every status transition, comment, metadata edit, PDF replacement, and resubmission (including admin self-acceptance) must write an entry in `thesis_audits` recording `changed_by_user_id` and event details.
5. **Copy alignment:** Member and moderator submissions enter review. Staging administrator submissions are accepted automatically. Staging copy uses Accepted for review approval and Public for staff-approved visibility.
