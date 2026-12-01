-- Term-scoped packing starts at the existing (run,term,identity) indexes.
-- A pre-12 worker must never resume packing an entire mixed-temperature run.
DROP FUNCTION osu_catalog.pack_snapshot_page(uuid,text,integer);
CREATE INDEX archive_publication_order ON osu_catalog.snapshot_versions(published_at DESC,run_id DESC)
  WHERE published_at IS NOT NULL;

CREATE FUNCTION osu_catalog.pack_snapshot_page(target uuid,target_term text,source text,page_size integer)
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
      FROM %2$s r WHERE last_seen_run=$1 AND term_code=$3 AND payload_id IS NOT NULL ORDER BY %1$s LIMIT $2) p
    GROUP BY term_code,fetched_at',keys,src) USING target,page_size,target_term
  LOOP
    fingerprint:=sha256(convert_to(batch.entries::text,'UTF8'));
    SELECT id INTO block FROM osu_catalog.archive_blocks WHERE kind=source AND digest=fingerprint;
    IF NOT FOUND THEN
      INSERT INTO osu_catalog.archive_blocks(kind,digest) VALUES(source,fingerprint)
      ON CONFLICT DO NOTHING RETURNING id INTO block;
      IF FOUND THEN
        EXECUTE format('INSERT INTO %1$s(block_id,%2$s) SELECT $1,%2$s FROM jsonb_populate_recordset(NULL::%1$s,$2)',members,columns_sql)
        USING block,batch.entries;
      ELSE
        SELECT id INTO STRICT block FROM osu_catalog.archive_blocks WHERE kind=source AND digest=fingerprint;
      END IF;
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

-- Keep an orphaned block sealed when its last archived observation moves back
-- to a hot table (quarantine fallback or upgrade from the two-head policy).
CREATE TABLE osu_catalog.restored_archive_blocks (
  block_id bigint PRIMARY KEY REFERENCES osu_catalog.archive_blocks(id)
);
CREATE TRIGGER immutable_archive BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.restored_archive_blocks
FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();

CREATE OR REPLACE FUNCTION osu_catalog.protect_block_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM osu_catalog.archive_observations WHERE block_id=NEW.block_id)
    OR EXISTS (SELECT FROM osu_catalog.restored_archive_blocks WHERE block_id=NEW.block_id) THEN
    RAISE EXCEPTION 'PERMANENT_ARCHIVE: referenced blocks are sealed';
  END IF;
  RETURN NEW;
END $$;

-- Only remove a dated reference when *every* indexed member and original
-- microsecond timestamp can already be read from the corresponding hot table.
CREATE FUNCTION osu_catalog.guard_restored_observation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source text; identity_sql text; different boolean;
BEGIN
  IF current_setting('osu_catalog.restoring_block',true) IS DISTINCT FROM OLD.block_id::text THEN
    RAISE EXCEPTION 'PERMANENT_ARCHIVE: archive observations are protected';
  END IF;
  SELECT kind INTO STRICT source FROM osu_catalog.archive_blocks WHERE id=OLD.block_id;
  identity_sql := CASE source WHEN 'course' THEN
    'r.course_id=m.course_id AND r.offering_number=m.offering_number AND r.campus_code=m.campus_code'
    ELSE 'r.class_number=m.class_number' END;
  EXECUTE format('SELECT EXISTS(SELECT FROM osu_catalog.%1$I m
      LEFT JOIN osu_catalog.%2$I r ON r.last_seen_run=$1 AND r.term_code=m.term_code AND %3$s
      WHERE m.block_id=$2 AND m.term_code=$3 AND (r.last_seen_run IS NULL OR r.fetched_at<>$4 OR
        r.data IS NOT NULL OR to_jsonb(m)-''block_id'' IS DISTINCT FROM to_jsonb(r)-ARRAY[''last_seen_run'',''fetched_at'',''data'']))',
    source||'_block_members',source||'_snapshot_rows',identity_sql)
    INTO different USING OLD.last_seen_run,OLD.block_id,OLD.term_code,OLD.fetched_at;
  IF different THEN RAISE EXCEPTION 'PERMANENT_ARCHIVE: hot records differ from archived observation'; END IF;
  INSERT INTO osu_catalog.restored_archive_blocks VALUES(OLD.block_id) ON CONFLICT DO NOTHING;
  RETURN OLD;
END $$;
DROP TRIGGER immutable_archive ON osu_catalog.archive_observations;
CREATE TRIGGER immutable_archive BEFORE UPDATE OR TRUNCATE ON osu_catalog.archive_observations
FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();
CREATE TRIGGER verified_restore BEFORE DELETE ON osu_catalog.archive_observations
FOR EACH ROW EXECUTE FUNCTION osu_catalog.guard_restored_observation();

CREATE FUNCTION osu_catalog.restore_snapshot_block(target uuid,target_term text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE observed record; cols text; n integer;
BEGIN
  SELECT o.block_id,o.fetched_at,b.kind INTO observed
  FROM osu_catalog.archive_observations o JOIN osu_catalog.archive_blocks b ON b.id=o.block_id
  WHERE o.last_seen_run=target AND o.term_code=target_term ORDER BY o.block_id LIMIT 1;
  IF NOT FOUND THEN RETURN 0; END IF;
  cols:=CASE observed.kind WHEN 'course' THEN
    'term_code,course_id,offering_number,campus_code,subject,catalog_number,title,description,payload_id'
    ELSE 'term_code,class_number,course_id,offering_number,campus_code,subject,catalog_number,payload_id' END;
  EXECUTE format('INSERT INTO osu_catalog.%1$I (%3$s,last_seen_run,fetched_at)
    SELECT %3$s,$1,$2 FROM osu_catalog.%2$I WHERE block_id=$3 AND term_code=$4',
    observed.kind||'_snapshot_rows',observed.kind||'_block_members',cols)
    USING target,observed.fetched_at,observed.block_id,target_term;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n=0 THEN RAISE EXCEPTION 'Empty archive block'; END IF;
  PERFORM set_config('osu_catalog.restoring_block',observed.block_id::text,true);
  DELETE FROM osu_catalog.archive_observations WHERE last_seen_run=target AND term_code=target_term AND block_id=observed.block_id;
  RETURN n;
END $$;
