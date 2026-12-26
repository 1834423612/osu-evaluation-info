-- Append decisions independently of immutable public imports. Undo is an event.
CREATE TABLE IF NOT EXISTS osu_identity.course_conflict_review (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_key text NOT NULL CHECK (case_key ~ '^1[0-9]{2}[248]/[0-9]{1,20}$'),
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  decision text NOT NULL CHECK (decision IN ('investigate','hold','release','reopen')),
  actor text NOT NULL CHECK (length(actor)>0),
  note text NOT NULL CHECK (length(btrim(note)) BETWEEN 4 AND 300),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS course_conflict_review_case
  ON osu_identity.course_conflict_review (case_key, id DESC);
