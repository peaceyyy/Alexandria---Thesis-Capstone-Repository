# School Review Role and Approval Policy

**Status:** Approved product direction for Slice 3 (`school-postgres-migration`).

## Purpose

Aligns staff review, member/moderator submission corrections, and administrator approval rules before implementing the school-backed review and correction workflow in `alexandria_scratch`.

## Role Matrix

| Role | Submit & own corrections | Review queue & comments | Status decisions & direct edits | User management |
| --- | --- | --- | --- | --- |
| **Member** | Submit (`for_review`), edit/replace PDF, and resubmit own `flagged` work | None | None | None |
| **Moderator** | Submit (`for_review`), edit/replace PDF, and resubmit own `flagged` work as owner | View active queue (excluding `trashed`) and leave field-level comments on **other** users' submissions to escalate to admins | None (cannot approve, flag, trash, restore, direct-edit metadata, or replace assets) | None |
| **Admin** | Submit (`for_review`), edit/replace PDF, and direct-publish / accept (including own submissions) | Full queue (including `trashed`) and field comments | Accept, flag, trash, restore, and direct-edit metadata/assets | Add, edit, and deactivate users |

## Guardrails

1. **No moderator self-review:** Moderators are blocked from adding review comments on their own submissions (`submitted_by_user_id === reviewer.id`); another moderator or an admin must review them.
2. **Owner corrections are ownership-scoped:** Any submission owner (`submitted_by_user_id === user.id`, whether `member` or `moderator`) may edit, replace the PDF, and resubmit their own `flagged` submission.
3. **No validation bypass for admin acceptance:** Direct publish or acceptance by an admin (including self-approval) must pass the exact same progress, date, publication venue/link, and PDF checks as every other submission.
4. **Explicit audit trail:** Every status transition, comment, metadata edit, PDF replacement, and resubmission (including admin self-acceptance) must write an entry in `thesis_audits` recording `changed_by_user_id` and event details.
5. **Copy alignment:** Update [submit-confirm-dialog.tsx](file:///c:/Users/Peace/.codex/worktrees/school-postgres-migration/Alexandria%20-%20DCISM%20Thesis%20Repository/Alexandria/app/upload/_components/submit-confirm-dialog.tsx) so it states that member and moderator submissions enter review while only administrators can publish/accept directly.
