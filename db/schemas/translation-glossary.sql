CREATE SCHEMA IF NOT EXISTS osu_translation;
CREATE TABLE IF NOT EXISTS osu_translation.academic_glossary (
  id text PRIMARY KEY CHECK (id='university'),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision>=0),
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(entries)='array' AND jsonb_array_length(entries)<=128),
  CHECK (octet_length(entries::text)<=40000)
);
INSERT INTO osu_translation.academic_glossary(id) VALUES('university') ON CONFLICT DO NOTHING;
COMMENT ON TABLE osu_translation.academic_glossary IS 'Public academic terminology only; revision zero uses the application seed. No user content. Operator writes require the current revision.';
