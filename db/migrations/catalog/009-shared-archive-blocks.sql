-- Indexed static membership is shared by immutable observation blocks. Each
-- run separately records the exact time the official page was fetched.
CREATE TABLE osu_catalog.archive_blocks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK(kind IN ('course','section')),
  digest bytea NOT NULL CHECK(octet_length(digest)=32),
  UNIQUE(kind,digest)
);
CREATE TABLE osu_catalog.archive_observations (
  last_seen_run uuid NOT NULL REFERENCES osu_catalog.sync_runs(id),
  term_code text NOT NULL, block_id bigint NOT NULL REFERENCES osu_catalog.archive_blocks(id),
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY(last_seen_run,term_code,block_id)
);
CREATE INDEX archive_observations_block ON osu_catalog.archive_observations(block_id,last_seen_run);
CREATE TABLE osu_catalog.packed_snapshots (
  run_id uuid PRIMARY KEY REFERENCES osu_catalog.sync_runs(id)
);

CREATE TABLE osu_catalog.course_block_members (
  block_id bigint NOT NULL REFERENCES osu_catalog.archive_blocks(id),
  term_code text NOT NULL, course_id text NOT NULL, offering_number text NOT NULL, campus_code text NOT NULL, subject text NOT NULL, catalog_number text NOT NULL, title text NOT NULL, description text NOT NULL,
  payload_id bigint NOT NULL REFERENCES osu_catalog.snapshot_payloads(id),
  PRIMARY KEY(block_id,term_code,course_id,offering_number,campus_code)
);
CREATE INDEX course_archive_identity ON osu_catalog.course_block_members(term_code,course_id,offering_number,campus_code,block_id);
CREATE INDEX course_archive_courses ON osu_catalog.course_block_members(term_code,subject,catalog_number,campus_code,block_id);
CREATE VIEW osu_catalog.course_observations AS
SELECT * FROM osu_catalog.course_snapshot_rows
UNION ALL
SELECT m.term_code,m.course_id,m.offering_number,m.campus_code,m.subject,m.catalog_number,m.title,m.description,NULL::jsonb AS data,o.fetched_at,o.last_seen_run,m.payload_id
FROM osu_catalog.archive_observations o JOIN osu_catalog.course_block_members m USING(block_id,term_code);
CREATE OR REPLACE VIEW osu_catalog.course_snapshots AS
SELECT r.term_code,r.course_id,r.offering_number,r.campus_code,r.subject,r.catalog_number,r.title,r.description,coalesce(r.data,p.data) AS data,r.fetched_at,r.last_seen_run
FROM osu_catalog.course_observations r LEFT JOIN osu_catalog.snapshot_payloads p ON p.id=r.payload_id;

CREATE TABLE osu_catalog.section_block_members (
  block_id bigint NOT NULL REFERENCES osu_catalog.archive_blocks(id),
  term_code text NOT NULL, class_number text NOT NULL, course_id text NOT NULL, offering_number text NOT NULL, campus_code text NOT NULL, subject text NOT NULL, catalog_number text NOT NULL,
  payload_id bigint NOT NULL REFERENCES osu_catalog.snapshot_payloads(id),
  PRIMARY KEY(block_id,term_code,class_number)
);
CREATE INDEX section_archive_identity ON osu_catalog.section_block_members(term_code,class_number,block_id);
CREATE INDEX section_archive_courses ON osu_catalog.section_block_members(term_code,subject,catalog_number,campus_code,block_id);
CREATE VIEW osu_catalog.section_observations AS
SELECT * FROM osu_catalog.section_snapshot_rows
UNION ALL
SELECT m.term_code,m.class_number,m.course_id,m.offering_number,m.campus_code,m.subject,m.catalog_number,NULL::jsonb AS data,o.fetched_at,o.last_seen_run,m.payload_id
FROM osu_catalog.archive_observations o JOIN osu_catalog.section_block_members m USING(block_id,term_code);
CREATE OR REPLACE VIEW osu_catalog.section_snapshots AS
SELECT r.term_code,r.class_number,r.course_id,r.offering_number,r.campus_code,r.subject,r.catalog_number,coalesce(r.data,p.data) AS data,r.fetched_at,r.last_seen_run
FROM osu_catalog.section_observations r LEFT JOIN osu_catalog.snapshot_payloads p ON p.id=r.payload_id;

CREATE FUNCTION osu_catalog.protect_block_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM osu_catalog.archive_observations WHERE block_id=NEW.block_id) THEN
    RAISE EXCEPTION 'PERMANENT_ARCHIVE: referenced blocks are sealed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sealed_members BEFORE INSERT ON osu_catalog.course_block_members FOR EACH ROW EXECUTE FUNCTION osu_catalog.protect_block_membership();
CREATE TRIGGER sealed_members BEFORE INSERT ON osu_catalog.section_block_members FOR EACH ROW EXECUTE FUNCTION osu_catalog.protect_block_membership();
CREATE TRIGGER immutable_archive BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.archive_blocks FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();
CREATE TRIGGER immutable_archive BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.archive_observations FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();
CREATE TRIGGER immutable_archive BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.course_block_members FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();
CREATE TRIGGER immutable_archive BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.section_block_members FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();
CREATE TRIGGER immutable_archive BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.packed_snapshots FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();
CREATE OR REPLACE FUNCTION osu_catalog.guard_snapshot_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE restored record;
BEGIN
  IF EXISTS (SELECT 1 FROM osu_catalog.snapshot_versions WHERE run_id=OLD.last_seen_run AND published_at IS NOT NULL) THEN
    IF TG_OP='UPDATE' AND OLD.payload_id IS NULL AND NEW.payload_id IS NOT NULL AND NEW.data IS NULL THEN
      restored := NEW;
      SELECT data INTO STRICT restored.data FROM osu_catalog.snapshot_payloads WHERE id=NEW.payload_id;
      restored.payload_id := NULL;
      IF restored IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
    END IF;
    IF TG_OP='DELETE' AND OLD.data IS NULL AND ((TG_TABLE_NAME='course_snapshot_rows' AND EXISTS(
      SELECT FROM osu_catalog.archive_observations o JOIN osu_catalog.course_block_members m USING(block_id,term_code)
      WHERE o.last_seen_run=OLD.last_seen_run AND o.fetched_at=OLD.fetched_at AND o.term_code=OLD.term_code
        AND m.block_id=nullif(current_setting('osu_catalog.packing_block',true),'')::bigint
        AND m.course_id=OLD.course_id AND m.offering_number=OLD.offering_number AND m.campus_code=OLD.campus_code
        AND to_jsonb(m)-'block_id'=to_jsonb(OLD)-ARRAY['fetched_at','last_seen_run','data'])) OR (TG_TABLE_NAME='section_snapshot_rows' AND EXISTS(
      SELECT FROM osu_catalog.archive_observations o JOIN osu_catalog.section_block_members m USING(block_id,term_code)
      WHERE o.last_seen_run=OLD.last_seen_run AND o.fetched_at=OLD.fetched_at AND o.term_code=OLD.term_code
        AND m.block_id=nullif(current_setting('osu_catalog.packing_block',true),'')::bigint
        AND m.class_number=to_jsonb(OLD)->>'class_number'
        AND to_jsonb(m)-'block_id'=to_jsonb(OLD)-ARRAY['fetched_at','last_seen_run','data']))) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'PERMANENT_ARCHIVE: published catalog records cannot be changed or removed';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION osu_catalog.pack_snapshot_page(target uuid,source text,page_size integer)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE src regclass; members regclass; keys text; columns_sql text; batch record;
  block bigint; fingerprint bytea; restored jsonb; n integer; packed integer:=0;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM osu_catalog.sync_runs r WHERE r.id=target AND r.status IN ('complete','failed')
      AND r.started_at<now()-interval '6 hours') THEN RAISE EXCEPTION 'Snapshot is open or resumable'; END IF;
  IF page_size NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Invalid archive page size'; END IF;
  IF source='course' THEN
    src:='osu_catalog.course_snapshot_rows'::regclass; members:='osu_catalog.course_block_members'::regclass;
    keys:='term_code,course_id,offering_number,campus_code';
    columns_sql:='term_code,course_id,offering_number,campus_code,subject,catalog_number,title,description,payload_id';
  ELSIF source='section' THEN
    src:='osu_catalog.section_snapshot_rows'::regclass; members:='osu_catalog.section_block_members'::regclass;
    keys:='term_code,class_number';
    columns_sql:='term_code,class_number,course_id,offering_number,campus_code,subject,catalog_number,payload_id';
  ELSE RAISE EXCEPTION 'Invalid archive source'; END IF;
  FOR batch IN EXECUTE format('SELECT term_code,fetched_at,array_agg(tid) tids,jsonb_agg(body ORDER BY %1$s) entries
    FROM (SELECT ctid tid,%1$s,fetched_at,to_jsonb(r)-ARRAY[''fetched_at'',''last_seen_run'',''data''] body
      FROM %2$s r WHERE last_seen_run=$1 AND payload_id IS NOT NULL ORDER BY %1$s LIMIT $2) p
    GROUP BY term_code,fetched_at',keys,src) USING target,page_size
  LOOP
    fingerprint:=sha256(convert_to(batch.entries::text,'UTF8'));
    INSERT INTO osu_catalog.archive_blocks(kind,digest) VALUES(source,fingerprint)
      ON CONFLICT DO NOTHING RETURNING id INTO block;
    IF FOUND THEN
      EXECUTE format('INSERT INTO %1$s(block_id,%2$s) SELECT $1,%2$s FROM jsonb_populate_recordset(NULL::%1$s,$2)',members,columns_sql)
        USING block,batch.entries;
    ELSE
      SELECT id INTO STRICT block FROM osu_catalog.archive_blocks WHERE kind=source AND digest=fingerprint;
    END IF;
    EXECUTE format('SELECT jsonb_agg(to_jsonb(m)-''block_id'' ORDER BY %s) FROM %s m WHERE block_id=$1',keys,members)
      INTO restored USING block;
    IF restored IS DISTINCT FROM batch.entries THEN RAISE EXCEPTION 'Archive block verification failed'; END IF;
    INSERT INTO osu_catalog.archive_observations(last_seen_run,term_code,block_id,fetched_at)
      VALUES(target,batch.term_code,block,batch.fetched_at);
    PERFORM set_config('osu_catalog.packing_block',block::text,true);
    EXECUTE format('DELETE FROM %s WHERE ctid=ANY($1) AND last_seen_run=$2',src) USING batch.tids,target;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>cardinality(batch.tids) THEN RAISE EXCEPTION 'Archive row count mismatch'; END IF;
    packed:=packed+n;
  END LOOP;
  RETURN packed;
END $$;
