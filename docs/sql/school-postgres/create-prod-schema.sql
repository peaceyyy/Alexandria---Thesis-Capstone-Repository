-- Consolidated Alexandria production schema for DCISM PostgreSQL 17.
-- Preconditions:
--   1. Dedicated production database slot (Option A) is provisioned and confirmed.
--   2. docs/sql/checks/school-postgres/preflight/prod-inventory.sql passed with
--      alexandria_prod_db_exists = false and can_create_schema = true.
--   3. Connected as the dedicated production database/schema owner.
-- Run order:
--   1. preflight/prod-inventory.sql
--   2. preflight/prod-login-candidates.sql
--   3. create-prod-schema.sql  <-- this file
--   4. preflight/prod-owner-grant-check.sql
--   5. grant-prod-browse-login.sql
--   6. grant-prod-write-login.sql
--   7. postflight/prod-schema-postflight.sql
--   8. postflight/prod-role-grants-postflight.sql
--   9. postflight/prod-runtime-browse-check.sql (as prod browse login)
--  10. postflight/prod-runtime-write-check.sql  (as prod write login)
-- Notes:
--   - Plain CREATE SCHEMA intentionally fails if alexandria_prod_db already exists.
--   - Shared Supabase project (fwqeevjyglgynaccdiyz, Option B) owns Auth and public.users;
--     no profile_links table is created in alexandria_prod_db.
--   - Confirmed DDL improvement vs staging scratch: thesis_tags.thesis_id includes
--     ON DELETE CASCADE so all 5 child tables cascade cleanly on owner-executed thesis delete.
--   - Includes the public-release schema (completed_on, conference_presented_on,
--     public_released_at, public_released_by, theses_public_release_check, and
--     matching field_key/event check values). Existing DBs created from the earlier
--     snapshot should run add-prod-public-release.sql instead.
--   - Do not put passwords or secrets in this file.
BEGIN;

CREATE SCHEMA alexandria_prod_db;
REVOKE ALL ON SCHEMA alexandria_prod_db FROM PUBLIC;

CREATE TABLE alexandria_prod_db.theses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL,
  abstract text NOT NULL,
  department text NOT NULL,
  year integer NOT NULL,
  research_area text,
  study_type text NOT NULL DEFAULT 'thesis'
    CHECK (study_type IN ('thesis', 'capstone')),
  review_status text NOT NULL DEFAULT 'for_review'
    CHECK (review_status IN ('for_review', 'flagged', 'accepted', 'trashed')),
  project_progress text
    CHECK (project_progress IN ('in_progress', 'completed')),
  proposal_approved_on date,
  completed_on date,
  conference_presented_on date,
  publication_date date,
  publication_link text,
  conference text,
  -- External Supabase Auth / public.users identity reference (no local profile_links table).
  submitted_by_user_id uuid,
  deployment_link text,
  recommendations text,
  lessons_learned text,
  request_id uuid,
  public_released_at timestamptz,
  public_released_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- A recorded release requires staff approval and evidence for the study type.
  -- The application validates the evidence and availability of the primary PDF.
  CONSTRAINT theses_public_release_check CHECK (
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
  )
);

CREATE TABLE alexandria_prod_db.thesis_authors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_prod_db.theses(id) ON DELETE CASCADE,
  user_id uuid,
  display_name text NOT NULL,
  contribution_role text NOT NULL
    CHECK (contribution_role IN ('author', 'adviser')),
  sort_order integer
);

CREATE TABLE alexandria_prod_db.thesis_tags (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_prod_db.theses(id) ON DELETE CASCADE,
  tag text NOT NULL
);

CREATE TABLE alexandria_prod_db.thesis_files (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_prod_db.theses(id) ON DELETE CASCADE,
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

CREATE TABLE alexandria_prod_db.thesis_review_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_prod_db.theses(id) ON DELETE CASCADE,
  field_key text NOT NULL
    CHECK (field_key IN (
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
    )),
  comment text NOT NULL
    CHECK (length(btrim(comment)) > 0),
  created_by_user_id uuid NOT NULL,
  addressed_at timestamptz,
  addressed_by_user_id uuid,
  member_revised_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE alexandria_prod_db.thesis_audits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_prod_db.theses(id) ON DELETE CASCADE,
  changed_by_user_id uuid NOT NULL,
  event text NOT NULL
    CHECK (event IN (
      'submitted',
      'comment_added',
      'comment_addressed',
      'status_changed',
      'metadata_edited',
      'pdf_replaced',
      'resubmitted',
      'public_released',
      'public_withdrawn'
    )),
  change_description text,
  change_details jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Browse, author, and tag indexes.
CREATE INDEX theses_browse_order_idx
  ON alexandria_prod_db.theses (review_status, year DESC, id DESC);

CREATE INDEX thesis_authors_thesis_order_idx
  ON alexandria_prod_db.thesis_authors (thesis_id, sort_order);

CREATE INDEX thesis_tags_thesis_tag_idx
  ON alexandria_prod_db.thesis_tags (thesis_id, tag);

-- File primary-PDF uniqueness index.
CREATE UNIQUE INDEX thesis_files_one_primary_idx
  ON alexandria_prod_db.thesis_files (thesis_id)
  WHERE is_primary;

-- Upload idempotency and submitter listing indexes.
CREATE UNIQUE INDEX theses_submitter_request_id_idx
  ON alexandria_prod_db.theses (submitted_by_user_id, request_id)
  WHERE submitted_by_user_id IS NOT NULL AND request_id IS NOT NULL;

CREATE INDEX theses_submitter_created_idx
  ON alexandria_prod_db.theses (submitted_by_user_id, created_at DESC, id DESC)
  WHERE submitted_by_user_id IS NOT NULL;

-- Review comments and thesis audit history indexes.
CREATE INDEX thesis_review_comments_thesis_created_idx
  ON alexandria_prod_db.thesis_review_comments (thesis_id, created_at ASC, id ASC);

CREATE INDEX thesis_audits_thesis_updated_idx
  ON alexandria_prod_db.thesis_audits (thesis_id, updated_at DESC, id DESC);

-- Dashboard and global activity timeline indexes.
CREATE INDEX thesis_audits_updated_id_idx
  ON alexandria_prod_db.thesis_audits (updated_at DESC, id DESC);

CREATE INDEX theses_status_created_idx
  ON alexandria_prod_db.theses (review_status, created_at DESC, id DESC);

REVOKE ALL ON ALL TABLES IN SCHEMA alexandria_prod_db FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA alexandria_prod_db FROM PUBLIC;

COMMIT;
