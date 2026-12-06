-- Review before running. Run as the scratch schema owner on the confirmed DCISM scratch database.
-- Adds Slice 3 review comment and audit history tables with full ReviewFieldKey coverage.
BEGIN;

CREATE TABLE alexandria_scratch.thesis_review_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_scratch.theses(id) ON DELETE CASCADE,
  field_key text NOT NULL
    CHECK (field_key IN (
      'title',
      'authors',
      'advisers',
      'department',
      'study_type',
      'project_progress',
      'proposal_approved_on',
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

CREATE TABLE alexandria_scratch.thesis_audits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thesis_id bigint NOT NULL
    REFERENCES alexandria_scratch.theses(id) ON DELETE CASCADE,
  changed_by_user_id uuid NOT NULL,
  event text NOT NULL
    CHECK (event IN (
      'submitted',
      'comment_added',
      'comment_addressed',
      'status_changed',
      'metadata_edited',
      'pdf_replaced',
      'resubmitted'
    )),
  change_description text,
  change_details jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX thesis_review_comments_thesis_created_idx
  ON alexandria_scratch.thesis_review_comments (thesis_id, created_at ASC, id ASC);

CREATE INDEX thesis_audits_thesis_updated_idx
  ON alexandria_scratch.thesis_audits (thesis_id, updated_at DESC, id DESC);

REVOKE ALL ON TABLE alexandria_scratch.thesis_review_comments, alexandria_scratch.thesis_audits FROM PUBLIC;
REVOKE ALL ON SEQUENCE alexandria_scratch.thesis_review_comments_id_seq, alexandria_scratch.thesis_audits_id_seq FROM PUBLIC;

COMMIT;
