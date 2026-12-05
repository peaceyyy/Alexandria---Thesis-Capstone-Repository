-- Review before running. Run as the scratch schema owner on the confirmed DCISM scratch database.
-- Adds school thesis PDF file metadata with at most one primary PDF per thesis.
-- A thesis with no PDF simply has no row in alexandria_scratch.thesis_files.
BEGIN;

CREATE TABLE alexandria_scratch.thesis_files (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_scratch.theses(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE
    CHECK (storage_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'),
  content_type text NOT NULL DEFAULT 'application/pdf'
    CHECK (content_type = 'application/pdf'),
  byte_size bigint NOT NULL
    CHECK (byte_size > 0),
  checksum_sha256 text NOT NULL
    CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  is_primary boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX thesis_files_one_primary_idx
  ON alexandria_scratch.thesis_files (thesis_id)
  WHERE is_primary;

REVOKE ALL ON TABLE alexandria_scratch.thesis_files FROM PUBLIC;
REVOKE ALL ON SEQUENCE alexandria_scratch.thesis_files_id_seq FROM PUBLIC;

COMMIT;
