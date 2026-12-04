-- Run manually in DCISM Adminer on the confirmed scratch database.
-- These VALUES exist only for this query. No tables are written or created.
WITH sample(id, title, year, review_status, progress, tag) AS (
  VALUES
    (1, 'alexandria-qa Completed', 2024, 'accepted', 'completed', 'qa-completed'),
    (2, 'alexandria-qa Member WIP', 2025, 'accepted', 'in_progress', 'qa-wip'),
    (3, 'alexandria-qa Pending WIP', 2023, 'for_review', 'in_progress', 'qa-pending'),
    (4, 'alexandria-qa Flagged WIP', 2022, 'flagged', 'in_progress', 'qa-flagged'),
    (5, 'alexandria-qa Trashed', 2021, 'trashed', 'in_progress', 'qa-trash'),
    (6, 'alexandria-qa Unclassified', 2020, 'accepted', NULL, 'qa-unclassified')
),
viewers(display_order, viewer, can_read_wip) AS (
  VALUES
    (1, 'guest', false),
    (2, 'active member', true),
    (3, 'inactive or missing profile', false)
)
SELECT
  v.viewer,
  count(s.id) AS visible_total,
  (array_agg(s.title ORDER BY s.year DESC, s.id DESC))[1] AS page_one,
  (array_agg(s.title ORDER BY s.year DESC, s.id DESC))[2] AS page_two,
  array_agg(s.tag ORDER BY s.year DESC, s.id DESC) AS visible_tags,
  array_agg(s.year ORDER BY s.year DESC, s.id DESC) AS visible_years
FROM viewers AS v
LEFT JOIN sample AS s
  ON s.review_status = 'accepted'
 AND (s.progress = 'completed' OR (v.can_read_wip AND s.progress = 'in_progress'))
GROUP BY v.display_order, v.viewer
ORDER BY v.display_order;
