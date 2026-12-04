-- Run in DCISM Adminer after table creation and again after the import.
SELECT
  count(*) AS links,
  count(*) FILTER (WHERE source_active AND source_role = 'member') AS active_members,
  count(*) FILTER (WHERE source_active AND source_role = 'moderator') AS active_moderators,
  count(*) FILTER (WHERE source_active AND source_role = 'admin') AS active_admins,
  count(*) FILTER (WHERE NOT source_active) AS inactive_links
FROM alexandria_scratch.profile_links;
