-- These optional, unverified browser observations do not establish identity.
-- One encrypted observation per distinct pair, UTC day and key version.
CREATE TABLE IF NOT EXISTS osu_identity.publication_geo (
  digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
  created_at timestamptz NOT NULL,
  key_id text NOT NULL CHECK (key_id ~ '^[a-f0-9]{16}$'),
  evidence bytea NOT NULL CHECK (octet_length(evidence) BETWEEN 29 AND 8192)
);
REVOKE ALL ON TABLE osu_identity.publication_geo FROM PUBLIC;
ALTER TABLE osu_identity.publication_event
  ADD COLUMN IF NOT EXISTS geo_digest bytea REFERENCES osu_identity.publication_geo(digest);
CREATE INDEX IF NOT EXISTS publication_geo_ref
  ON osu_identity.publication_event (geo_digest) WHERE geo_digest IS NOT NULL;
