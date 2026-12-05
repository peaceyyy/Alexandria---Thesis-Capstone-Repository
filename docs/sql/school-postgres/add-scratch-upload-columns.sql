-- Review before running. Run as the scratch schema owner on the confirmed DCISM scratch database.
-- Adds the Slice 2 upload metadata columns, idempotent request tracking, and submission list index.
BEGIN;

ALTER TABLE alexandria_scratch.theses
  ADD COLUMN deployment_link text,
  ADD COLUMN recommendations text,
  ADD COLUMN lessons_learned text,
  ADD COLUMN request_id uuid,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX theses_submitter_request_id_idx
  ON alexandria_scratch.theses (submitted_by_user_id, request_id)
  WHERE submitted_by_user_id IS NOT NULL AND request_id IS NOT NULL;

CREATE INDEX theses_submitter_created_idx
  ON alexandria_scratch.theses (submitted_by_user_id, created_at DESC, id DESC)
  WHERE submitted_by_user_id IS NOT NULL;

COMMIT;
