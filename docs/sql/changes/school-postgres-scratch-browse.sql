-- Review before running. Use only the confirmed DCISM scratch database.
-- A plain CREATE SCHEMA deliberately fails if this schema already exists.
BEGIN;

CREATE SCHEMA alexandria_scratch;
REVOKE ALL ON SCHEMA alexandria_scratch FROM PUBLIC;

CREATE TABLE alexandria_scratch.theses (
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
  publication_date date,
  publication_link text,
  conference text,
  -- An external identity reference until the profile ownership model is chosen.
  submitted_by_user_id uuid
);

CREATE TABLE alexandria_scratch.thesis_authors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_scratch.theses(id) ON DELETE CASCADE,
  user_id uuid,
  display_name text NOT NULL,
  contribution_role text NOT NULL
    CHECK (contribution_role IN ('author', 'adviser')),
  sort_order integer
);

CREATE TABLE alexandria_scratch.thesis_tags (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL REFERENCES alexandria_scratch.theses(id),
  tag text NOT NULL
);

CREATE INDEX theses_browse_order_idx
  ON alexandria_scratch.theses (review_status, year DESC, id DESC);
CREATE INDEX thesis_authors_thesis_order_idx
  ON alexandria_scratch.thesis_authors (thesis_id, sort_order);
CREATE INDEX thesis_tags_thesis_tag_idx
  ON alexandria_scratch.thesis_tags (thesis_id, tag);

REVOKE ALL ON ALL TABLES IN SCHEMA alexandria_scratch FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA alexandria_scratch FROM PUBLIC;

COMMIT;
