-- A metadata-only cutover. Existing inline JSON remains readable while compacting.
SET LOCAL search_path = pg_catalog;
CREATE TABLE osu_catalog.snapshot_payloads (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  digest bytea NOT NULL UNIQUE CHECK(octet_length(digest)=32),
  data jsonb NOT NULL
);
CREATE TRIGGER snapshot_payloads_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.snapshot_payloads
FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.protect_course_changes();

CREATE FUNCTION osu_catalog.intern_snapshot_payload(body jsonb) RETURNS bigint
LANGUAGE plpgsql STRICT AS $$
DECLARE fingerprint bytea := sha256(convert_to(body::text,'UTF8')); matched bigint;
BEGIN
  SELECT id INTO matched FROM osu_catalog.snapshot_payloads WHERE digest=fingerprint AND data=body;
  IF FOUND THEN RETURN matched; END IF;
  INSERT INTO osu_catalog.snapshot_payloads(digest,data) VALUES(fingerprint,body)
    ON CONFLICT(digest) DO NOTHING RETURNING id INTO matched;
  IF FOUND THEN RETURN matched; END IF;
  SELECT id INTO STRICT matched FROM osu_catalog.snapshot_payloads WHERE digest=fingerprint AND data=body;
  RETURN matched;
END $$;

-- Rebind catalog and cross-schema views to the logical records after the rename.
CREATE TEMP TABLE catalog_dependent_views ON COMMIT DROP AS
SELECT DISTINCT v.oid::regclass::text view_name,pg_get_viewdef(v.oid) definition
FROM pg_depend d JOIN pg_rewrite rw ON rw.oid=d.objid JOIN pg_class v ON v.oid=rw.ev_class
WHERE d.classid='pg_rewrite'::regclass AND d.refclassid='pg_class'::regclass AND v.relkind='v'
  AND d.refobjid IN ('osu_catalog.course_snapshots'::regclass,'osu_catalog.section_snapshots'::regclass);
CREATE TEMP TABLE catalog_reader_grants ON COMMIT DROP AS
SELECT c.relname AS view_name,CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END AS grantee,
  a.is_grantable FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
WHERE c.oid IN ('osu_catalog.course_snapshots'::regclass,'osu_catalog.section_snapshots'::regclass)
  AND a.privilege_type='SELECT' AND a.grantee<>c.relowner
UNION ALL SELECT relname,quote_ident(pg_get_userbyid(relowner)),true FROM pg_class
WHERE oid IN ('osu_catalog.course_snapshots'::regclass,'osu_catalog.section_snapshots'::regclass)
  AND pg_get_userbyid(relowner)<>current_user;

-- These facilities require site-specific policy/view changes before cutover.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_class c WHERE c.oid IN ('osu_catalog.course_snapshots'::regclass,'osu_catalog.section_snapshots'::regclass)
    AND (c.relrowsecurity OR c.relforcerowsecurity))
    OR EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid IN ('osu_catalog.course_snapshots'::regclass,'osu_catalog.section_snapshots'::regclass)
    AND a.attacl IS NOT NULL)
    OR EXISTS (SELECT FROM pg_depend d JOIN pg_rewrite rw ON rw.oid=d.objid JOIN pg_class c ON c.oid=rw.ev_class
      WHERE d.classid='pg_rewrite'::regclass AND d.refclassid='pg_class'::regclass AND c.relkind='m'
      AND d.refobjid IN ('osu_catalog.course_snapshots'::regclass,'osu_catalog.section_snapshots'::regclass)) THEN
    RAISE EXCEPTION 'Custom catalog row security, column grants or materialized views require an explicit migration';
  END IF;
END $$;

ALTER TABLE osu_catalog.course_snapshots RENAME TO course_snapshot_rows;
ALTER TABLE osu_catalog.section_snapshots RENAME TO section_snapshot_rows;
ALTER TABLE osu_catalog.course_snapshot_rows ALTER COLUMN data DROP NOT NULL,
  ADD COLUMN payload_id bigint,
  ADD FOREIGN KEY (payload_id) REFERENCES osu_catalog.snapshot_payloads(id) NOT VALID,
  ADD CHECK (num_nonnulls(data,payload_id)=1) NOT VALID;
ALTER TABLE osu_catalog.section_snapshot_rows ALTER COLUMN data DROP NOT NULL,
  ADD COLUMN payload_id bigint,
  ADD FOREIGN KEY (payload_id) REFERENCES osu_catalog.snapshot_payloads(id) NOT VALID,
  ADD CHECK (num_nonnulls(data,payload_id)=1) NOT VALID;

CREATE VIEW osu_catalog.course_snapshots AS
SELECT r.term_code,r.course_id,r.offering_number,r.campus_code,r.subject,r.catalog_number,r.title,r.description,
  coalesce(r.data,p.data) data,r.fetched_at,r.last_seen_run
FROM osu_catalog.course_snapshot_rows r LEFT JOIN osu_catalog.snapshot_payloads p ON p.id=r.payload_id;
CREATE VIEW osu_catalog.section_snapshots AS
SELECT r.term_code,r.class_number,r.course_id,r.offering_number,r.campus_code,r.subject,r.catalog_number,
  coalesce(r.data,p.data) data,r.fetched_at,r.last_seen_run
FROM osu_catalog.section_snapshot_rows r LEFT JOIN osu_catalog.snapshot_payloads p ON p.id=r.payload_id;

DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM pg_temp.catalog_dependent_views LOOP
    EXECUTE format('CREATE OR REPLACE VIEW %s AS %s',item.view_name,item.definition);
  END LOOP;
  FOR item IN SELECT * FROM pg_temp.catalog_reader_grants LOOP
    EXECUTE format('GRANT SELECT ON osu_catalog.%I TO %s %s',item.view_name,item.grantee,
      CASE WHEN item.is_grantable THEN 'WITH GRANT OPTION' ELSE '' END);
  END LOOP;
END $$;

-- A published row may change its physical representation once. Verify all
-- logical columns, including the exact payload and the original observation time.
CREATE FUNCTION osu_catalog.guard_snapshot_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE restored record;
BEGIN
  IF EXISTS (SELECT 1 FROM osu_catalog.snapshot_versions WHERE run_id=OLD.last_seen_run AND published_at IS NOT NULL) THEN
    IF TG_OP='UPDATE' AND OLD.payload_id IS NULL AND NEW.payload_id IS NOT NULL AND NEW.data IS NULL THEN
      restored := NEW;
      SELECT data INTO STRICT restored.data FROM osu_catalog.snapshot_payloads WHERE id=NEW.payload_id;
      restored.payload_id := NULL;
      IF restored IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
    END IF;
    RAISE EXCEPTION 'PERMANENT_ARCHIVE: published catalog records cannot be changed or removed';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS permanent_archive_course ON osu_catalog.course_snapshot_rows;
DROP TRIGGER IF EXISTS permanent_archive_section ON osu_catalog.section_snapshot_rows;
CREATE TRIGGER permanent_archive_course BEFORE UPDATE OR DELETE ON osu_catalog.course_snapshot_rows
FOR EACH ROW EXECUTE FUNCTION osu_catalog.guard_snapshot_row();
CREATE TRIGGER permanent_archive_section BEFORE UPDATE OR DELETE ON osu_catalog.section_snapshot_rows
FOR EACH ROW EXECUTE FUNCTION osu_catalog.guard_snapshot_row();

CREATE TABLE osu_catalog.compaction_queue (
  run_id uuid NOT NULL REFERENCES osu_catalog.sync_runs(id),
  source text NOT NULL CHECK(source IN ('course','section')),
  last_key text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY(run_id,source)
);
INSERT INTO osu_catalog.compaction_queue(run_id,source)
SELECT id,source FROM osu_catalog.sync_runs CROSS JOIN (VALUES ('course'),('section')) sources(source);
