# Handoff: Sign-Up Modernization, Email Verification Flow & `usc_id` Cleanup

**Date:** 2026-12-14  
**Origin:** Follow-up spun out from User & Role Management Option B hardening ([User Management Ownership & Future Migration Audit](../decisions/user-management-ownership-and-migration-audit.md)).  
**Architecture Context:** Under Decision 1 = **Option B**, authentication (`auth.users`) and user profiles/roles/deactivation (`public.users`) stay on **Supabase**, while thesis records and reviews run on **DCISM PostgreSQL** (`alexandria_scratch`).

---

## Why This Requires Its Own Dedicated Track

1. **Email verification link UX is incomplete after signup:**
   - Currently `SignUpForm` ([Alexandria/app/(auth)/_components/sign-up-form.tsx](../../Alexandria/app/(auth)/_components/sign-up-form.tsx)) calls `router.replace(getPostAuthDestination())` immediately when `gateway.registerMember(payload)` succeeds instead of presenting a clear "Check your `@usc.edu.ph` inbox and click the verification link" screen (plus resend-confirmation, expired/invalid link handling, and verifying how Supabase Auth redirects back into Next.js).
2. **`usc_id` & registration field modernization:**
   - `SignUpForm` still labels the email input `"Student email"` even for professors and alumni, and still requires `usc_id` for `student` registrations.
   - Code-side hardening already rejects `"0"` / `"0000"` placeholders ([Alexandria/lib/auth/auth-validation.ts](../../Alexandria/lib/auth/auth-validation.ts)), omits `<= 0` metadata in `registerMember()`, and omits `usc_id` from runtime selects in `resolveCurrentUser()` and `getUsers()` ([Alexandria/lib/services/auth-service.ts](../../Alexandria/lib/services/auth-service.ts), [Alexandria/lib/services/user-service.ts](../../Alexandria/lib/services/user-service.ts)).
   - The new conversation should decide cleanly whether to remove `usc_id` from `SignUpForm` altogether or keep it optional, modernize the registration UI (following `.agent/skills/ui-ux-design/design-governance/SKILL.md`), and align client/server validation messages.
3. **End-to-end backend/Supabase alignment under Option B:**
   - Verify Supabase Auth `emailRedirectTo`, confirmation callback handling, `handle_new_user()` trigger parity in `public.users`, `"user_banned"` / `ACCOUNT_DEACTIVATED` login feedback, and any residual non-`@usc.edu.ph` or `usc_id` cleanup in Supabase.

---

## Ready-to-Use Initial Prompt for the New Conversation

```text
You are taking over a dedicated track for modernizing Alexandria's Sign-Up UI, email verification flow, and registration/backend alignment under our Option B architecture (workspace: C:\Users\Peace\Documents\vscode\Personal Projects\Alexandria - DCISM Thesis Repository).

First, read:
- docs/handoffs/signup-modernization-handoff.md
- docs/decisions/user-management-ownership-and-migration-audit.md
- docs/sql/checks/supabase/preflight/usc-id-and-users-audit.sql
- Alexandria/app/(auth)/_components/sign-up-form.tsx
- Alexandria/lib/auth/auth-validation.ts
- Alexandria/lib/services/auth-service.ts
- Alexandria/lib/auth/auth-routing.ts and any existing /auth callback/verify routes

Before making UI or architectural changes:
1. Check existing login/auth/callback routes and Supabase Auth verification handling (`signUp` `emailRedirectTo`, confirmation callback/token exchange, resend email verification, and error states).
2. Load `.agent/skills/ui-ux-design/design-governance/SKILL.md` (Sparks + Kairou) and align with me on:
   - Whether `usc_id` should be removed from the sign-up UI or kept optional while remaining nullable in `public.users` and omitted from hot-path selects.
   - The post-signup verification UX (clicking the confirmation link sent by Supabase email, resend cooldown/feedback, callback landing page, and copy updates for student/professor/alumni `@usc.edu.ph` emails).
   - Any Supabase cleanup needed for existing rows once `usc-id-and-users-audit.sql` results are reviewed.
```
