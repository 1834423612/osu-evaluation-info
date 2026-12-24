-- Additive, schema-local evidence. No reference-edition or student-workspace writes.
CREATE TABLE IF NOT EXISTS osu_planning.academic_source (
  source_key text PRIMARY KEY, canonical_url text UNIQUE NOT NULL,
  owner_unit text NOT NULL, kind text NOT NULL, policy jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  last_success_document_id text REFERENCES osu_planning.source_document(id),
  last_checked_at timestamptz, next_check_at timestamptz, lease_until timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','available','unavailable','expired','withdrawn','restricted'))
);
CREATE INDEX IF NOT EXISTS academic_due ON osu_planning.academic_source(next_check_at,source_key) WHERE enabled;
CREATE TABLE IF NOT EXISTS osu_planning.academic_source_scope (
  source_key text REFERENCES osu_planning.academic_source, scope jsonb NOT NULL,
  CHECK (scope ? 'campus' AND scope->>'campus' IN ('COL','LMA','MNS','MRN','NWK','WST')),
  PRIMARY KEY(source_key,scope)
);
CREATE TABLE IF NOT EXISTS osu_planning.source_attempt (
  run_id text, source_key text REFERENCES osu_planning.academic_source,
  attempt_no integer CHECK(attempt_no>0), checked_at timestamptz NOT NULL,
  status text NOT NULL, http_status smallint, error_code text, elapsed_ms integer,
  document_id text REFERENCES osu_planning.source_document, etag text, last_modified text,
  PRIMARY KEY(run_id,source_key,attempt_no)
);
CREATE TABLE IF NOT EXISTS osu_planning.evidence_span (
  span_id text PRIMARY KEY, extraction_id text NOT NULL REFERENCES osu_planning.source_extraction,
  locator jsonb NOT NULL, digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  excerpt text CHECK (length(excerpt)<=240)
);
CREATE TABLE IF NOT EXISTS osu_planning.academic_claim (
  claim_id text PRIMARY KEY CHECK (claim_id ~ '^[a-f0-9]{64}$'),
  source_key text NOT NULL REFERENCES osu_planning.academic_source,
  semantic_key text NOT NULL, kind text NOT NULL, scope jsonb NOT NULL, effective_from int NOT NULL,
  until_exclusive int NOT NULL, predicate jsonb NOT NULL, adapter text NOT NULL,
  course text NOT NULL, search_text text NOT NULL, supersedes text REFERENCES osu_planning.academic_claim,
  FOREIGN KEY (source_key,scope) REFERENCES osu_planning.academic_source_scope(source_key,scope),
  CHECK (effective_from<until_exclusive)
);
CREATE INDEX IF NOT EXISTS claim_scope ON osu_planning.academic_claim(scope,semantic_key,effective_from,until_exclusive);
CREATE INDEX IF NOT EXISTS claim_text ON osu_planning.academic_claim USING gin(to_tsvector('english',search_text));
CREATE TABLE IF NOT EXISTS osu_planning.claim_evidence (
  claim_id text REFERENCES osu_planning.academic_claim, span_id text REFERENCES osu_planning.evidence_span,
  relation text CHECK (relation IN ('supports','excepts','refutes')),
  PRIMARY KEY(claim_id,span_id,relation)
);
CREATE TABLE IF NOT EXISTS osu_planning.claim_review (
  review_id text PRIMARY KEY, claim_id text NOT NULL REFERENCES osu_planning.academic_claim,
  decision text NOT NULL CHECK (decision IN ('approved','pending','rejected','revoked')),
  reason text NOT NULL, reviewed_at timestamptz NOT NULL, reviewer_role text NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  UNIQUE(claim_id,reviewed_at)
);
CREATE INDEX IF NOT EXISTS review_at ON osu_planning.claim_review(claim_id,reviewed_at DESC);
CREATE TABLE IF NOT EXISTS osu_planning.syllabus_feature (
  code text, snapshot_id text, content_hash text CHECK (content_hash ~ '^[a-f0-9]{64}$'),
  extractor_version text, feature text, ordinal integer CHECK (ordinal>=0), scope jsonb NOT NULL,
  value jsonb NOT NULL, locator jsonb NOT NULL, issues jsonb NOT NULL,
  PRIMARY KEY(code,snapshot_id,content_hash,extractor_version,feature,ordinal)
);
CREATE INDEX IF NOT EXISTS syllabus_identity ON osu_planning.syllabus_feature(scope);
CREATE TABLE IF NOT EXISTS osu_planning.knowledge_release (
  release_id text PRIMARY KEY CHECK (release_id ~ '^[a-f0-9]{64}$'), manifest jsonb NOT NULL,
  built_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS osu_planning.knowledge_member (
  release_id text REFERENCES osu_planning.knowledge_release, claim_id text REFERENCES osu_planning.academic_claim,
  review_id text NOT NULL REFERENCES osu_planning.claim_review,
  state text NOT NULL CHECK (state IN ('approved','review')),
  PRIMARY KEY(release_id,claim_id)
);
CREATE INDEX IF NOT EXISTS knowledge_by_claim ON osu_planning.knowledge_member(claim_id);
CREATE TABLE IF NOT EXISTS osu_planning.knowledge_active (
  channel text PRIMARY KEY, release_id text REFERENCES osu_planning.knowledge_release,
  revision integer NOT NULL CHECK(revision>0), activated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS osu_planning.knowledge_activation (
  channel text, revision integer, release_id text REFERENCES osu_planning.knowledge_release,
  reason text NOT NULL, activated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(channel,revision)
);

-- Match the canonical document order used by syllabusBackupDocument. A
-- planning-only restore can still verify historical evidence without the
-- sibling syllabus archive, but cannot use that evidence for current ranking.
CREATE OR REPLACE FUNCTION osu_planning.workload_current(archive jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE matching boolean;
BEGIN
  IF archive IS NULL OR to_regclass('osu_syllabus.document_versions') IS NULL
     OR to_regclass('osu_syllabus.entries') IS NULL
     OR to_regprocedure('osu_syllabus.official_modified(text)') IS NULL THEN
    RETURN false;
  END IF;
  SELECT d.snapshot_id::text=archive->>'snapshotId'
     AND d.content_hash=archive->>'contentHash'
     AND e.term_id::text=archive->>'termId'
     AND e.term_code=archive->>'termCode'
     AND e.entity_id::text=archive->>'entityId'
     AND e.subject=archive->>'subject'
     AND e.catalog_number=archive->>'catalogNumber'
     AND e.class_number=archive->>'classNumber'
  INTO matching
  FROM osu_syllabus.document_versions d
  JOIN osu_syllabus.entries e USING(code)
  WHERE d.code=archive->>'code'
  ORDER BY osu_syllabus.official_modified(d.data->>'modifiedAt') DESC NULLS LAST,
    d.first_fetched_at DESC,d.content_hash DESC
  LIMIT 1;
  RETURN COALESCE(matching,false);
END $$;
