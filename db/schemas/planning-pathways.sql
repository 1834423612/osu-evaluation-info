-- Immutable public releases. Keep every edition for rollback and include this
-- schema in the planning archive. No account or individual student records.
CREATE SCHEMA IF NOT EXISTS osu_planning;
CREATE TABLE IF NOT EXISTS osu_planning.pathway_release (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{64}$'),
  format integer NOT NULL CHECK (format > 0),
  meta json NOT NULL CHECK (json_typeof(meta) = 'object'),
  sources json NOT NULL CHECK (json_typeof(sources) = 'object'),
  programs integer NOT NULL CHECK (programs > 0),
  courses integer NOT NULL CHECK (courses > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- JSON preserves the authored order of course keys within each term. JSONB
-- would reorder those keys, changing both the schedule and the release digest.
CREATE TABLE IF NOT EXISTS osu_planning.pathway_program (
  release text NOT NULL REFERENCES osu_planning.pathway_release(id),
  code text NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  summary json NOT NULL CHECK (summary->>'code' IS NOT DISTINCT FROM code),
  program json NOT NULL CHECK (program->>'code' IS NOT DISTINCT FROM code),
  PRIMARY KEY (release, code),
  UNIQUE (release, position)
);
CREATE TABLE IF NOT EXISTS osu_planning.pathway_course (
  release text NOT NULL REFERENCES osu_planning.pathway_release(id),
  code text NOT NULL,
  evidence json CHECK (json_typeof(evidence) = 'object'),
  guides json NOT NULL CHECK (json_typeof(guides) = 'array'),
  sections json NOT NULL CHECK (json_typeof(sections) = 'array'),
  PRIMARY KEY (release, code),
  CHECK (evidence IS NOT NULL OR json_array_length(guides) > 0)
);
-- Optional on releases published before substitutions were introduced.
CREATE TABLE IF NOT EXISTS osu_planning.pathway_substitution (
  release text PRIMARY KEY REFERENCES osu_planning.pathway_release(id),
  data json NOT NULL CHECK (json_typeof(data) = 'object')
);
CREATE TABLE IF NOT EXISTS osu_planning.pathway_current (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  release text NOT NULL REFERENCES osu_planning.pathway_release(id)
);
