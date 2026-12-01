CREATE TABLE osu_catalog.search_chunks(
  digest bytea PRIMARY KEY CHECK(octet_length(digest)=32),
  payload bytea NOT NULL CHECK(octet_length(payload) BETWEEN 1 AND 262144)
);
ALTER TABLE osu_catalog.search_artifacts ALTER COLUMN payload DROP NOT NULL,
  ADD COLUMN parts bytea[], ADD COLUMN payload_run uuid, ADD COLUMN source_signature bytea,
  ADD CHECK ((payload IS NOT NULL AND parts IS NULL) OR
             (payload IS NULL AND cardinality(parts)>0 AND payload_run IS NOT NULL));
CREATE INDEX search_artifacts_source ON osu_catalog.search_artifacts(term_code,format_version,source_signature)
  WHERE source_signature IS NOT NULL;
CREATE VIEW osu_catalog.search_artifact_payloads AS
SELECT a.run_id,a.term_code,a.format_version,a.digest,coalesce(a.payload_run,a.run_id) AS payload_run,
  coalesce(a.payload,(SELECT string_agg(c.payload,''::bytea ORDER BY part.position)
    FROM unnest(a.parts) WITH ORDINALITY part(digest,position)
    JOIN osu_catalog.search_chunks c ON c.digest=part.digest)) AS payload
FROM osu_catalog.search_artifacts a;

-- An exact ordered identity for all builder inputs. Inline legacy rows can be
-- prepared independently while the storage migration works through them.
CREATE FUNCTION osu_catalog.search_source_signature(target uuid,term text) RETURNS bytea LANGUAGE sql STABLE AS $$
  WITH entries AS (
    SELECT 'c' kind,course_id,offering_number detail,campus_code,subject,catalog_number,payload_id
    FROM osu_catalog.course_observations WHERE last_seen_run=target AND term_code=term
    UNION ALL
    SELECT 's',course_id,class_number,campus_code,subject,catalog_number,payload_id
    FROM osu_catalog.section_observations WHERE last_seen_run=target AND term_code=term
  ) SELECT CASE WHEN count(*)>0 AND count(*)=count(payload_id) THEN
    sha256(convert_to(string_agg(jsonb_build_array(kind,course_id,detail,campus_code,subject,catalog_number,payload_id)::text,E'\n'
    ORDER BY kind,course_id,detail,campus_code,subject,catalog_number),'UTF8')) END FROM entries
$$;

DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT a.grantee,a.is_grantable FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid='osu_catalog.search_artifacts'::regclass AND a.privilege_type='SELECT' AND a.grantee<>c.relowner LOOP
    EXECUTE format('GRANT SELECT ON osu_catalog.search_artifact_payloads TO %s %s',
      CASE WHEN item.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(item.grantee)) END,
      CASE WHEN item.is_grantable THEN 'WITH GRANT OPTION' ELSE '' END);
  END LOOP;
END $$;
