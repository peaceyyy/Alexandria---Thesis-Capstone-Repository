-- Apply only to the reviewed DCISM scratch database.
BEGIN;

CREATE TABLE alexandria_scratch.profile_links (
  supabase_subject uuid PRIMARY KEY,
  source_role text NOT NULL CHECK (source_role IN ('member', 'moderator', 'admin')),
  source_active boolean NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE alexandria_scratch.profile_links IS
  'Staging identity links. Role and activation are historical snapshots and must not authorize requests.';

REVOKE ALL ON TABLE alexandria_scratch.profile_links FROM PUBLIC;

COMMIT;
