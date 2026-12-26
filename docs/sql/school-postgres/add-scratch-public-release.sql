-- Reviewed staging preflight: school-postgres-public-release.sql.
-- Run as the schema owner of the s24103175_alexandria staging database.
-- Existing staging rows are all work in progress. New fields start as NULL.

BEGIN;

DO $staging$
BEGIN
  IF current_database() <> 's24103175_alexandria'
    OR to_regnamespace('alexandria_scratch') IS NULL
    OR to_regnamespace('alexandria_prod_db') IS NOT NULL
  THEN
    RAISE EXCEPTION 'Connect to the confirmed Alexandria staging database before applying this migration';
  END IF;
END;
$staging$;

ALTER TABLE alexandria_scratch.theses
  ADD COLUMN completed_on date,
  ADD COLUMN conference_presented_on date,
  ADD COLUMN public_released_at timestamptz,
  ADD COLUMN public_released_by uuid;

-- A recorded release requires staff approval and evidence for the study type.
-- The application validates the evidence and availability of the primary PDF.
ALTER TABLE alexandria_scratch.theses
  ADD CONSTRAINT theses_public_release_check CHECK (
    (public_released_at IS NULL AND public_released_by IS NULL)
    OR (
      public_released_at IS NOT NULL
      AND public_released_by IS NOT NULL
      AND review_status = 'accepted'
      AND project_progress IS NOT DISTINCT FROM 'completed'
      AND (
        completed_on IS NULL
        OR completed_on <= (public_released_at AT TIME ZONE 'Asia/Manila')::date
      )
      AND (
        study_type = 'capstone'
        OR (
          study_type = 'thesis'
          AND (
            conference_presented_on IS NULL
            OR conference_presented_on <= (public_released_at AT TIME ZONE 'Asia/Manila')::date
          )
          AND NULLIF(btrim(conference), '') IS NOT NULL
        )
      )
    )
  );

ALTER TABLE alexandria_scratch.thesis_review_comments
  DROP CONSTRAINT thesis_review_comments_field_key_check,
  ADD CONSTRAINT thesis_review_comments_field_key_check CHECK (field_key IN (
    'title',
    'authors',
    'advisers',
    'department',
    'study_type',
    'project_progress',
    'proposal_approved_on',
    'completed_on',
    'conference_presented_on',
    'publication_date',
    'publication_link',
    'conference',
    'research_area',
    'tags',
    'abstract',
    'recommendations',
    'lessons_learned',
    'pdf_general',
    'deployment_link',
    'teaser_thumbnail'
  ));

ALTER TABLE alexandria_scratch.thesis_audits
  DROP CONSTRAINT thesis_audits_event_check,
  ADD CONSTRAINT thesis_audits_event_check CHECK (event IN (
    'submitted',
    'comment_added',
    'comment_addressed',
    'status_changed',
    'metadata_edited',
    'pdf_replaced',
    'resubmitted',
    'public_released',
    'public_withdrawn'
  ));

-- Table-level SELECT and INSERT grants already cover newly added columns.
-- Extend only the existing writer's column-level UPDATE grant.
GRANT UPDATE (completed_on, conference_presented_on, public_released_at, public_released_by)
  ON TABLE alexandria_scratch.theses TO s24103175_alexandria_write;

COMMIT;