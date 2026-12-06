-- Draft for review and manual use on the confirmed DCISM scratch database.
-- Inserts six synthetic browse cards and their synthetic contributors and tags.
-- This does not create accounts or file objects. It requires empty browse tables.
BEGIN;

LOCK TABLE alexandria_scratch.theses,
  alexandria_scratch.thesis_authors,
  alexandria_scratch.thesis_tags IN SHARE ROW EXCLUSIVE MODE;

DO $empty$
BEGIN
  IF EXISTS (SELECT 1 FROM alexandria_scratch.theses)
    OR EXISTS (SELECT 1 FROM alexandria_scratch.thesis_authors)
    OR EXISTS (SELECT 1 FROM alexandria_scratch.thesis_tags)
  THEN
    RAISE EXCEPTION 'The scratch browse tables must be empty before seeding';
  END IF;
END;
$empty$;

WITH fixture(
  title, year, department, study_type, review_status, project_progress,
  proposal_approved_on, publication_date, publication_link, conference, tag
) AS (
  VALUES
    ('alexandria-qa Completed', 2024, 'CS', 'thesis', 'accepted', 'completed',
      DATE '2024-01-15', DATE '2024-06-15',
      'https://example.invalid/alexandria-qa/completed', 'Synthetic QA venue', 'qa-completed'),
    ('alexandria-qa Member WIP', 2025, 'IT', 'capstone', 'accepted', 'in_progress',
      DATE '2025-01-15', NULL, NULL, NULL, 'qa-wip'),
    ('alexandria-qa Pending WIP', 2023, 'IS', 'thesis', 'for_review', 'in_progress',
      DATE '2023-01-15', NULL, NULL, NULL, 'qa-pending'),
    ('alexandria-qa Flagged WIP', 2022, 'CS', 'thesis', 'flagged', 'in_progress',
      DATE '2022-01-15', NULL, NULL, NULL, 'qa-flagged'),
    ('alexandria-qa Trashed', 2021, 'IT', 'capstone', 'trashed', 'in_progress',
      DATE '2021-01-15', NULL, NULL, NULL, 'qa-trash'),
    ('alexandria-qa Unclassified', 2020, 'IS', 'thesis', 'accepted', NULL,
      NULL, NULL, NULL, NULL, 'qa-unclassified')
),
new_theses AS (
  INSERT INTO alexandria_scratch.theses (
    title, abstract, year, department, study_type, review_status, project_progress,
    proposal_approved_on, publication_date, publication_link, conference
  )
  SELECT
    title, 'Synthetic record for the Alexandria browse rehearsal.',
    year, department, study_type, review_status, project_progress,
    proposal_approved_on, publication_date, publication_link, conference
  FROM fixture
  RETURNING id, title
),
new_authors AS (
  INSERT INTO alexandria_scratch.thesis_authors (
    thesis_id, display_name, contribution_role, sort_order
  )
  SELECT id, 'Synthetic QA contributor: ' || title, 'author', 1
  FROM new_theses
  RETURNING id
),
new_tags AS (
  INSERT INTO alexandria_scratch.thesis_tags (thesis_id, tag)
  SELECT t.id, f.tag
  FROM new_theses AS t
  JOIN fixture AS f ON f.title = t.title
  RETURNING id
)
SELECT
  (SELECT count(*) FROM new_theses) AS inserted_theses,
  (SELECT count(*) FROM new_authors) AS inserted_authors,
  (SELECT count(*) FROM new_tags) AS inserted_tags;

COMMIT;
