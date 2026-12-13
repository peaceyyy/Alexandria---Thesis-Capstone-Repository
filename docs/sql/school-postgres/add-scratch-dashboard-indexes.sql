-- Review before running. Run as the scratch schema owner on the confirmed DCISM scratch database.
-- Adds global audit timeline and status/created_at indexes for the admin dashboard and activity log.
BEGIN;

CREATE INDEX IF NOT EXISTS thesis_audits_updated_id_idx
  ON alexandria_scratch.thesis_audits (updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS theses_status_created_idx
  ON alexandria_scratch.theses (review_status, created_at DESC, id DESC);

COMMIT;
