-- Staging migration: make completed_on and conference_presented_on optional
-- for publicly released studies on alexandria_scratch.theses.
-- Run as the schema owner of the s24103175_alexandria staging database.
--
-- Notes:
--   - No column types, defaults, or grants change (both date columns are
--     already nullable and already granted to s24103175_alexandria_write).
--   - When a date IS present, it must still be on or before the release date
--     in Asia/Manila.
--   - Conference name remains required for publicly released theses.
--   - Do NOT apply to production until staging verification passes.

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
