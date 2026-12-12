CREATE TABLE osu_diagnostics.diagnostic_feedback (
  id uuid PRIMARY KEY,
  actor_digest text NOT NULL,
  payload_digest text NOT NULL,
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  observed_context jsonb CHECK(jsonb_typeof(observed_context)='object'),
  status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','resolved')),
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX diagnostic_feedback_created ON osu_diagnostics.diagnostic_feedback(created_at DESC,id DESC);
CREATE INDEX diagnostic_feedback_status ON osu_diagnostics.diagnostic_feedback(status,created_at DESC,id DESC);
