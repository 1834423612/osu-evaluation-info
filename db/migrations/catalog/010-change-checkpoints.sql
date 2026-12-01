CREATE TABLE osu_catalog.change_work (
  run_id uuid NOT NULL REFERENCES osu_catalog.snapshot_versions(run_id),
  term_code text NOT NULL,
  previous_run_id uuid NOT NULL REFERENCES osu_catalog.snapshot_versions(run_id),
  last_course_id text NOT NULL,
  processed_courses integer NOT NULL,
  PRIMARY KEY(run_id,term_code)
);
-- Only an entire term enters the public, append-only feed. Staged rows are
-- disposable if an operator quarantines the source or its predecessor.
CREATE TABLE osu_catalog.pending_course_changes (LIKE osu_catalog.course_changes);
ALTER TABLE osu_catalog.pending_course_changes DROP COLUMN id,
  ADD PRIMARY KEY (run_id,term_code,course_id,offering_number,campus_code),
  ADD FOREIGN KEY (run_id,term_code) REFERENCES osu_catalog.change_work(run_id,term_code) ON DELETE CASCADE;
