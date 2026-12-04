-- Manual check on the confirmed DCISM scratch database through Adminer or psql.
-- This uses actual scratch tables and simulated viewer scopes. It returns counts only.
BEGIN READ ONLY;

WITH viewers(display_order, viewer, can_read_wip) AS (
  VALUES (1, 'guest', false), (2, 'active member', true)
),
matching AS (
  SELECT v.display_order, t.id, t.year
  FROM viewers AS v
  CROSS JOIN alexandria_scratch.theses AS t
  WHERE t.review_status = 'accepted'
    AND (t.project_progress = 'completed'
      OR (v.can_read_wip AND t.project_progress = 'in_progress'))
),
page_one AS (
  SELECT DISTINCT ON (display_order) display_order, id
  FROM matching
  ORDER BY display_order, year DESC, id DESC
)
SELECT
  v.viewer,
  (SELECT count(*) FROM matching AS m WHERE m.display_order = v.display_order)
    AS visible_total,
  p.id IS NOT NULL AS has_page_one,
  (SELECT count(*) FROM alexandria_scratch.thesis_authors AS a WHERE a.thesis_id = p.id)
    AS page_one_author_count,
  (SELECT count(*) FROM alexandria_scratch.thesis_tags AS t WHERE t.thesis_id = p.id)
    AS page_one_tag_count
FROM viewers AS v
LEFT JOIN page_one AS p ON p.display_order = v.display_order
ORDER BY v.display_order;

ROLLBACK;
