-- Durable public directory observations. A later directory refresh only replaces its cache.
CREATE TABLE IF NOT EXISTS osu_directory.person_evidence (
    evidence_key text PRIMARY KEY CHECK (evidence_key ~ '^[0-9a-f]{64}$'),
    name_dot_number text NOT NULL CHECK (name_dot_number ~ '^[a-z0-9_-]+\.[0-9]{1,10}$'),
    display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 180),
    source_kind text NOT NULL CHECK (source_kind IN ('department_directory', 'archived_directory', 'official_teaching', 'academic_document')),
    source_ref text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 2048),
    source_url text CHECK (source_url ~ '^https?://'),
    archive_url text CHECK (archive_url ~ '^https?://'),
    observed_on date,
    term text,
    title text,
    organization text,
    campus_code text,
    course_key text,
    verified_on date NOT NULL,
    CHECK (source_kind <> 'archived_directory' OR observed_on IS NOT NULL),
    CHECK (source_kind <> 'official_teaching' OR (term IS NOT NULL AND course_key IS NOT NULL AND campus_code IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS person_evidence_account_idx
    ON osu_directory.person_evidence (name_dot_number, source_kind, observed_on DESC);
