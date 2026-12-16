-- Read-only preflight/health audit for Supabase public.users, usc_id hygiene, and Auth ban parity.
-- Target: Supabase Dashboard -> SQL Editor ONLY.
-- Under Decision 1 Option B, user management stays on Supabase — do NOT run this in DCISM Adminer / pgAdmin (public.users does not exist on DCISM Postgres).
-- Strictly read-only: prints counts and schema metadata only, never PII (email, usc_id numbers, names, reasons).

-- 1) Verify public.users.usc_id remains nullable bigint.
SELECT
  table_schema,
  table_name,
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'users'
  AND column_name IN ('usc_id', 'role', 'deactivated_at', 'deactivation_reason', 'deactivated_by_user_id')
ORDER BY column_name;

-- 2) Aggregate usc_id hygiene, USC email domain compliance, and active/deactivated role counts.
SELECT
  COUNT(*)::bigint AS total_users,
  COUNT(*) FILTER (WHERE lower(split_part(email, '@', 2)) <> 'usc.edu.ph')::bigint AS non_usc_email_count,
  COUNT(*) FILTER (WHERE usc_id IS NULL)::bigint AS null_usc_id_count,
  COUNT(*) FILTER (WHERE usc_id = 0)::bigint AS zero_usc_id_count,
  COUNT(*) FILTER (WHERE usc_id > 0)::bigint AS positive_usc_id_count,
  COUNT(*) FILTER (WHERE role = 'admin' AND deactivated_at IS NULL)::bigint AS active_admin_count,
  COUNT(*) FILTER (WHERE role = 'moderator' AND deactivated_at IS NULL)::bigint AS active_moderator_count,
  COUNT(*) FILTER (WHERE role = 'member' AND deactivated_at IS NULL)::bigint AS active_member_count,
  COUNT(*) FILTER (WHERE deactivated_at IS NOT NULL)::bigint AS deactivated_user_count
FROM public.users;

-- 3) Aggregate parity check between public.users.deactivated_at and auth.users.banned_until.
SELECT
  COUNT(*) FILTER (
    WHERE pu.deactivated_at IS NOT NULL
      AND (au.banned_until IS NULL OR au.banned_until <= NOW())
  )::bigint AS deactivated_without_auth_ban_count,
  COUNT(*) FILTER (
    WHERE pu.deactivated_at IS NULL
      AND au.banned_until IS NOT NULL
      AND au.banned_until > NOW()
  )::bigint AS active_but_auth_banned_count,
  COUNT(*) FILTER (WHERE au.id IS NULL)::bigint AS users_missing_auth_row_count
FROM public.users AS pu
LEFT JOIN auth.users AS au ON au.id = pu.id;

-- 4) Verify handle_new_user trigger definition handles optional usc_id cleanly.
SELECT
  p.proname AS function_name,
  position('NULLIF' IN pg_get_functiondef(p.oid)) > 0 AS uses_nullif_on_metadata,
  position('usc_id' IN pg_get_functiondef(p.oid)) > 0 AS references_usc_id
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'handle_new_user';
