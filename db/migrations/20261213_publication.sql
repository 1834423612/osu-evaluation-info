-- Separate from opt-in product analytics. No content or plaintext identifiers.
CREATE TABLE IF NOT EXISTS osu_identity.publication_event (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z_-]{1,23}\.[a-z][a-z_-]{1,31}$'),
  target_digest bytea NOT NULL CHECK (octet_length(target_digest) = 32),
  key_id text NOT NULL CHECK (key_id ~ '^[a-f0-9]{16}$'),
  evidence bytea NOT NULL CHECK (octet_length(evidence) BETWEEN 29 AND 16384)
);
REVOKE ALL ON TABLE osu_identity.publication_event FROM PUBLIC;
CREATE INDEX IF NOT EXISTS publication_by_target ON osu_identity.publication_event (target_digest,created_at DESC);
CREATE INDEX IF NOT EXISTS publication_expiry ON osu_identity.publication_event USING brin(created_at) WITH (pages_per_range=32);
