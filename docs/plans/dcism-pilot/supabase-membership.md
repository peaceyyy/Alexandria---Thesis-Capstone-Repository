# Check who can become a member

The signup form checks for a USC email address. The checked-in Supabase trigger creates a member profile when Auth creates a user. Confirm that the live admission rules protect member access even when signup happens outside the app form.

Suggested branch is `codex/dcism-pilot-membership` if a policy or code change is needed. Start with a local review and coordinate with the existing signup work before editing shared auth files.

## Prepare locally

- Trace signup, email confirmation, profile creation, role changes, and deactivation. Identify where a new account gains member access and where the approved roster rule could be enforced.
- Prepare a narrow policy change with a clear place to enforce admission in Supabase, if needed. Include the treatment of existing accounts and staff-issued accounts in the review.

## Finish with the department

- Confirm the approved roster and existing exceptions. Verify the actual Auth settings, trigger or hook, and grants with the project owner.
- Use approved test accounts to show that an eligible person can join and an unapproved, unverified, or deactivated person cannot gain protected access.

Start with the [auth service](../../../Alexandria/lib/services/auth-service.ts), [checked-in profile trigger](../../sql/changes/admin-dashboard-backend.sql), and [repository access policy](../../decisions/repository-access-and-progress-policy.md).
