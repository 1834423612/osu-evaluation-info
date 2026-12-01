-- Pre-existing manifests stay readable. The maintenance writer seals new or
-- rebuilt manifests; no data rewrite or chunk scan is required during rollout.
ALTER TABLE osu_catalog.search_artifacts ADD COLUMN manifest_seal bytea;
CREATE FUNCTION osu_catalog.search_manifest_seal(target uuid, term text, version integer, origin uuid,
  digest text, parts bytea[], signature bytea) RETURNS bytea
LANGUAGE sql IMMUTABLE AS $$
  SELECT sha256(record_send(ROW(target,term,version,origin,digest,parts,signature)))
$$;

CREATE FUNCTION osu_catalog.valid_search_parts(parts bytea[]) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
  SELECT cardinality(parts)>0 AND NOT EXISTS (SELECT 1 FROM unnest(parts) part(digest)
    LEFT JOIN osu_catalog.search_chunks c USING(digest)
    WHERE c.digest IS NULL OR c.digest<>sha256(c.payload))
$$;

-- Check compressed blocks individually. The seal binds their original order,
-- complete wire digest and embedded generation to the immutable builder inputs.
CREATE FUNCTION osu_catalog.valid_search_manifest(target uuid, term text, version integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT a.manifest_seal IS NOT NULL AND a.parts IS NOT NULL
    AND a.manifest_seal=osu_catalog.search_manifest_seal(a.run_id,a.term_code,a.format_version,
        a.payload_run,a.digest,a.parts,a.source_signature)
    AND osu_catalog.valid_search_parts(a.parts)
  FROM osu_catalog.search_artifacts a
  WHERE a.run_id=target AND a.term_code=term AND a.format_version=version
$$;

-- Hash rows in primary-key order. Each chain step consumes at most 128 row
-- hashes (4 KiB). Hot publications do not visit historical member tables.
CREATE FUNCTION osu_catalog.search_input_signature(target uuid, term text) RETURNS bytea
LANGUAGE plpgsql STABLE AS $$
DECLARE packed boolean; source text; kind text; fields text; keys text; entry bytea;
  chain bytea := sha256(convert_to('search-input-v2','UTF8'));
  batch bytea; n integer;
BEGIN
  SELECT EXISTS(SELECT 1 FROM osu_catalog.archive_observations
    WHERE last_seen_run=target AND term_code=term) INTO packed;
  FOREACH kind IN ARRAY ARRAY['course','section'] LOOP
    source := format('osu_catalog.%I',kind || CASE WHEN packed THEN '_observations' ELSE '_snapshot_rows' END);
    IF kind='course' THEN
      fields:='course_id,offering_number,campus_code,subject,catalog_number,payload_id';
      keys:='course_id,offering_number,campus_code';
    ELSE
      fields:='class_number,course_id,campus_code,subject,catalog_number,payload_id';
      keys:='class_number';
    END IF;
    batch:=''::bytea;
    n:=0;
    FOR entry IN EXECUTE format('SELECT CASE WHEN payload_id IS NOT NULL THEN sha256(record_send(ROW(%s))) END
      FROM %s WHERE last_seen_run=$1 AND term_code=$2 ORDER BY %s',fields,source,keys) USING target,term
    LOOP
      IF entry IS NULL THEN RETURN NULL; END IF;
      batch:=batch||entry;
      n:=n+1;
      IF n % 128=0 THEN chain:=sha256(chain||batch); batch:=''::bytea; END IF;
    END LOOP;
    IF n=0 THEN RETURN NULL; END IF;
    chain:=sha256(chain||batch||int4send(n));
  END LOOP;
  RETURN chain;
END $$;

