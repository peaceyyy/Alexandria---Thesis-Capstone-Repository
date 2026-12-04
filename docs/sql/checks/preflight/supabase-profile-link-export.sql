-- Run this SELECT in Alexandria Supabase SQL Editor.
-- Copy the result cell privately into the DCISM scratch database.
-- Keep the generated SQL and its account identifiers out of chat and Git.
WITH profiles AS (
  SELECT
    p.id AS supabase_subject,
    p.role AS source_role,
    p.deactivated_at IS NULL AS source_active,
    a.id IS NOT NULL AS auth_user_exists
  FROM public.users AS p
  LEFT JOIN auth.users AS a ON a.id = p.id
)
SELECT CASE
  WHEN count(*) = 4
    AND count(*) FILTER (WHERE auth_user_exists AND source_active) = 4
    AND count(*) FILTER (WHERE source_role = 'member') = 1
    AND count(*) FILTER (WHERE source_role = 'moderator') = 2
    AND count(*) FILTER (WHERE source_role = 'admin') = 1
  THEN format($school$
BEGIN;

LOCK TABLE alexandria_scratch.profile_links IN SHARE ROW EXCLUSIVE MODE;
DO $empty$
BEGIN
  IF EXISTS (SELECT 1 FROM alexandria_scratch.profile_links) THEN
    RAISE EXCEPTION 'Scratch profile links must be empty before importing';
  END IF;
END;
$empty$;

INSERT INTO alexandria_scratch.profile_links (supabase_subject, source_role, source_active)
VALUES
  %s;

COMMIT;
$school$, string_agg(
    format('(%L::uuid, %L, %L::boolean)', supabase_subject, source_role, source_active),
    E',\n  ' ORDER BY supabase_subject
  ))
END AS school_import_sql
FROM profiles;
