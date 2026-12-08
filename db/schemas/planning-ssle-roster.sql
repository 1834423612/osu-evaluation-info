CREATE SCHEMA IF NOT EXISTS osu_planning;
CREATE TABLE IF NOT EXISTS osu_planning.ssle_roster_snapshot (
  id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{64}$'),
  term text NOT NULL CHECK (term ~ '^(Autumn|Spring|Summer) [0-9]{4}$'),
  source_url text NOT NULL CHECK (source_url = 'https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp'),
  accurate_as_of date NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  row_count integer NOT NULL CHECK (row_count > 0),
  campuses text[] NOT NULL,
  departments text[] NOT NULL,
  partitions jsonb NOT NULL CHECK (jsonb_typeof(partitions) = 'array'),
  UNIQUE (term, id)
);
-- Identical public rows may be printed twice; class number alone is not a teacher identity.
CREATE TABLE IF NOT EXISTS osu_planning.ssle_roster_row (
  snapshot_id text NOT NULL REFERENCES osu_planning.ssle_roster_snapshot(id),
  ordinal integer NOT NULL CHECK (ordinal > 0),
  campus text NOT NULL,
  department text,
  subject text NOT NULL,
  catalog_number text NOT NULL,
  component text NOT NULL,
  class_number text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  activation_date date NOT NULL,
  comments text NOT NULL,
  PRIMARY KEY (snapshot_id, ordinal)
);
CREATE INDEX IF NOT EXISTS ssle_roster_class_idx
  ON osu_planning.ssle_roster_row (snapshot_id, campus, class_number);

-- Publication order records corrections even when content reverts to a known snapshot.
CREATE TABLE IF NOT EXISTS osu_planning.ssle_roster_publication (
  revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  term text NOT NULL,
  snapshot_id text NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (term, snapshot_id) REFERENCES osu_planning.ssle_roster_snapshot(term, id)
);
CREATE INDEX IF NOT EXISTS ssle_roster_publication_term_idx
  ON osu_planning.ssle_roster_publication (term, revision DESC);
CREATE OR REPLACE VIEW osu_planning.ssle_roster_current AS
  SELECT DISTINCT ON (term) term, snapshot_id, revision, published_at
  FROM osu_planning.ssle_roster_publication ORDER BY term, revision DESC;
