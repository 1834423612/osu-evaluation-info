-- Installed explicitly by the edition importer. Scheduled catalog collection
-- has no dependency on the presence or version of this independent archive.
CREATE SCHEMA IF NOT EXISTS osu_catalog;
CREATE TABLE osu_catalog.course_conversion_edition (
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),
  dataset_sha256 text NOT NULL CHECK (dataset_sha256 ~ '^[a-f0-9]{64}$'),
  manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[a-f0-9]{64}$'),
  source_pdf bytea NOT NULL,
  dataset_gzip bytea NOT NULL CHECK (octet_length(dataset_gzip) > 0),
  manifest json NOT NULL,
  source_bytes integer NOT NULL CHECK (source_bytes > 0 AND source_bytes = octet_length(source_pdf)),
  dataset_bytes integer NOT NULL CHECK (dataset_bytes > 0),
  imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_sha256, dataset_sha256),
  CHECK (encode(sha256(source_pdf), 'hex') = source_sha256),
  CHECK (encode(sha256(convert_to(manifest::text, 'UTF8')), 'hex') = manifest_sha256),
  CHECK ((manifest->>'sourceSha256') IS NOT DISTINCT FROM source_sha256
     AND (manifest->>'datasetSha256') IS NOT DISTINCT FROM dataset_sha256)
);
CREATE FUNCTION osu_catalog.retain_course_conversion_edition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Course conversion archive editions are immutable'; END;
$$;
CREATE TRIGGER course_conversion_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON osu_catalog.course_conversion_edition
  FOR EACH STATEMENT EXECUTE FUNCTION osu_catalog.retain_course_conversion_edition();

