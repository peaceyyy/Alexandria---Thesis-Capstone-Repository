-- Manual read-only check after seeding the six synthetic DCISM browse fixtures.
SELECT
  t.title,
  t.year,
  t.review_status,
  t.project_progress,
  (SELECT count(*) FROM alexandria_scratch.thesis_authors AS a WHERE a.thesis_id = t.id)
    AS authors,
  ARRAY(
    SELECT tag.tag FROM alexandria_scratch.thesis_tags AS tag
    WHERE tag.thesis_id = t.id ORDER BY tag.tag
  ) AS tags
FROM alexandria_scratch.theses AS t
WHERE t.title IN (
  'alexandria-qa Completed',
  'alexandria-qa Member WIP',
  'alexandria-qa Pending WIP',
  'alexandria-qa Flagged WIP',
  'alexandria-qa Trashed',
  'alexandria-qa Unclassified'
)
ORDER BY t.year DESC, t.id DESC;
