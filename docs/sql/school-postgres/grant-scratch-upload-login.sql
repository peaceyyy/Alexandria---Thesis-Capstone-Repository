  -- Draft for human review. Apply only on the confirmed DCISM scratch database
  -- after add-scratch-upload-columns.sql succeeds.
  -- Replace the placeholder once with the approved non-owner write login.
  -- Retains the browse role as strictly read-only and leaves profile_links ungranted.
  BEGIN;

  DO $grant$
  DECLARE
    write_login constant text := 'REPLACE_WITH_APPROVED_WRITE_LOGIN';
    write_role pg_catalog.pg_roles%ROWTYPE;
    scratch_owner oid;
  BEGIN
    IF write_login = 'REPLACE_WITH_APPROVED_WRITE_LOGIN' THEN
      RAISE EXCEPTION 'Set the approved DCISM write login before applying this grant';
    END IF;

    SELECT * INTO STRICT write_role FROM pg_catalog.pg_roles WHERE rolname = write_login;
    SELECT nspowner INTO STRICT scratch_owner
    FROM pg_catalog.pg_namespace WHERE nspname = 'alexandria_scratch';

    IF NOT write_role.rolcanlogin OR write_role.rolsuper OR write_role.rolcreaterole
      OR write_role.rolcreatedb OR write_role.rolreplication OR write_role.rolbypassrls
      OR pg_has_role(write_role.oid, scratch_owner, 'MEMBER')
      OR has_schema_privilege(write_role.oid, 'alexandria_scratch', 'CREATE')
    THEN
      RAISE EXCEPTION 'The write login must be separate from the schema owner and have no admin privileges';
    END IF;

    IF NOT has_database_privilege(write_role.oid, current_database(), 'CONNECT') THEN
      RAISE EXCEPTION 'Ask DCISM to grant this login CONNECT on the scratch database';
    END IF;

    EXECUTE format('GRANT USAGE ON SCHEMA alexandria_scratch TO %I', write_login);
    EXECUTE format(
      'GRANT SELECT, INSERT ON TABLE alexandria_scratch.theses, alexandria_scratch.thesis_authors, alexandria_scratch.thesis_tags, alexandria_scratch.thesis_files TO %I',
      write_login
    );
    EXECUTE format(
      'GRANT USAGE, SELECT ON SEQUENCE alexandria_scratch.theses_id_seq, alexandria_scratch.thesis_authors_id_seq, alexandria_scratch.thesis_tags_id_seq, alexandria_scratch.thesis_files_id_seq TO %I',
      write_login
    );
  END;
  $grant$;

  COMMIT;
