-- Production migration: make completed_on and conference_presented_on optional
-- for publicly released studies on alexandria_prod_db.theses.
-- Mirrors docs/sql/school-postgres/relax-scratch-public-release-dates.sql (verified on staging).
--
-- Preconditions:
--   1. Connected as the alexandria_prod_db schema owner on the production database.
--   2. alexandria_prod_db exists and alexandria_scratch does NOT exist.
--
-- Notes:
--   - No column types, defaults, or grants change (both date columns are
--     already nullable and already granted to the prod write login).
--   - When a date IS present, it must still be on or before the release date
--     in Asia/Manila.
--   - Conference name remains required for publicly released theses.

BEGIN;

DO $prod$
BEGIN
  IF to_regnamespace('alexandria_prod_db') IS NULL
    OR to_regnamespace('alexandria_scratch') IS NOT NULL
  THEN
    RAISE EXCEPTION 'Connect to the confirmed Alexandria production database (alexandria_prod_db present, alexandria_scratch absent)';
  END IF;
END;
$prod$;

ALTER TABLE alexandria_prod_db.theses
  DROP CONSTRAINT theses_public_release_check,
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

COMMIT;
