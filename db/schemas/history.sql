-- Apply as one transaction with history-stock.sql. No locks on catalog rows.
CREATE SCHEMA IF NOT EXISTS __HISTORY__;
CREATE TABLE IF NOT EXISTS __HISTORY__.publication (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0, schema_version int NOT NULL CHECK (schema_version=1)
);
INSERT INTO __HISTORY__.publication(schema_version) SELECT 1
 WHERE NOT EXISTS(SELECT FROM __HISTORY__.publication);

CREATE TABLE IF NOT EXISTS __HISTORY__.batch (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL, manifest text NOT NULL CHECK(manifest ~ '^[0-9a-f]{64}$'),
  published_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  rolled_back_at timestamptz, summary jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS active_batch ON __HISTORY__.batch(name) WHERE rolled_back_at IS NULL;
CREATE TABLE IF NOT EXISTS __HISTORY__.source (
  doc bigint PRIMARY KEY CHECK(doc>0 AND doc<1152921504606846976),
  kind text NOT NULL CHECK(kind IN ('regional','lima','eari','A_E_only','reported_all_marks')),
  url text NOT NULL CHECK(length(url)<=512), sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  labels text[], filename text, eari_check text,
  batch_id integer NOT NULL REFERENCES __HISTORY__.batch,
  UNIQUE(kind,url,sha256)
);
CREATE TABLE IF NOT EXISTS __HISTORY__.section (
  strm smallint NOT NULL CHECK(strm BETWEEN 1124 AND 1998 AND strm%10 IN (2,4,8)),
  class_number text NOT NULL CHECK(class_number ~ '^[0-9]+$'),
  campus text NOT NULL CHECK(campus IN ('MNS','MRN','LMA','WST','NWK','COL')),
  subject text NOT NULL CHECK(subject ~ '^[A-Z0-9]+$'), catalog text NOT NULL CHECK(catalog ~ '^[0-9]+([.][0-9]+)?[A-Z]*$'),
  grade_doc bigint REFERENCES __HISTORY__.source, grade_total int CHECK(grade_total>=10),
  counts int[], source_lines int[], original_strm smallint,
  schedule_doc bigint REFERENCES __HISTORY__.source, locator text,
  enrolled int CHECK(enrolled>=0), capacity int CHECK(capacity>=0),
  batch_id integer NOT NULL REFERENCES __HISTORY__.batch,
  disputed boolean NOT NULL DEFAULT false,
  PRIMARY KEY(strm,class_number),
  CHECK(grade_doc IS NOT NULL OR schedule_doc IS NOT NULL),
  CHECK((grade_doc IS NULL)=(counts IS NULL) AND (grade_doc IS NULL)=(grade_total IS NULL)
    AND (grade_doc IS NULL)=(source_lines IS NULL) AND (grade_doc IS NOT NULL OR original_strm IS NULL)),
  CHECK(schedule_doc IS NOT NULL OR (enrolled IS NULL AND capacity IS NULL AND locator IS NULL))
);
CREATE INDEX IF NOT EXISTS history_course_term ON __HISTORY__.section(campus,subject,catalog,strm);
CREATE TABLE IF NOT EXISTS __HISTORY__.enrollment (
  campus text NOT NULL CHECK(campus='COL'),
  subject text NOT NULL CHECK(subject ~ '^[A-Z0-9]+$'), catalog text NOT NULL CHECK(catalog ~ '^[0-9]+([.][0-9]+)?[A-Z]*$'),
  strm smallint NOT NULL CHECK(strm BETWEEN 1124 AND 1998 AND strm%10 IN (2,4,8)),
  doc bigint NOT NULL REFERENCES __HISTORY__.source, row_no int NOT NULL,
  basis text NOT NULL CHECK(basis IN ('report_current','prior_15_day')),
  enrolled_sections int NOT NULL CHECK(enrolled_sections>0),
  enrollment int NOT NULL CHECK(enrollment>0), capacity int, open_seats int,
  batch_id integer NOT NULL REFERENCES __HISTORY__.batch,
  PRIMARY KEY(campus,subject,catalog,strm)
);
-- Bound source FK checks when rolling back several thousand documents.
CREATE INDEX IF NOT EXISTS history_grades ON __HISTORY__.section(grade_doc) WHERE grade_doc IS NOT NULL;
CREATE INDEX IF NOT EXISTS history_schedules ON __HISTORY__.section(schedule_doc) WHERE schedule_doc IS NOT NULL;
CREATE INDEX IF NOT EXISTS history_reports ON __HISTORY__.enrollment(doc);
-- Only the previous values of enriched records are retained for LIFO rollback.
CREATE TABLE IF NOT EXISTS __HISTORY__.patch (
  batch_id integer NOT NULL REFERENCES __HISTORY__.batch,
  relation text NOT NULL CHECK(relation IN ('section','enrollment','source')),
  previous jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS __HISTORY__.title (
  campus text NOT NULL, subject text NOT NULL, catalog text NOT NULL, strm smallint NOT NULL,
  title text NOT NULL, url text NOT NULL, digest text NOT NULL, locator text NOT NULL,
  batch_id integer NOT NULL REFERENCES __HISTORY__.batch,
  PRIMARY KEY(campus,subject,catalog,strm)
);
ALTER TABLE __HISTORY__.title ADD COLUMN IF NOT EXISTS companion jsonb;
REVOKE ALL ON SCHEMA __HISTORY__ FROM PUBLIC;
