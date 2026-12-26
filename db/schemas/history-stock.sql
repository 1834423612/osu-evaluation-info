-- Mirrors FIND_CATALOG_SNAPSHOT_SQL with an additional archive membership
-- check. Resolve heads before accessing either hot rows or packed archives.
CREATE OR REPLACE VIEW __HISTORY__.catalog_heads AS
  SELECT a.term_code,a.run_id
  FROM osu_catalog.term_archives a
  JOIN LATERAL (
    SELECT r.id FROM osu_catalog.sync_runs r
    JOIN osu_catalog.snapshot_versions v ON v.run_id=r.id
    WHERE r.status='complete' AND r.completed_at IS NOT NULL
      AND v.published_at IS NOT NULL AND v.published_at<=transaction_timestamp()
      AND r.terms ? a.term_code
    ORDER BY v.published_at DESC, r.id DESC LIMIT 1
  ) current_head ON current_head.id=a.run_id
  WHERE a.term_code ~ '^1[0-9]{2}[248]$';
CREATE OR REPLACE VIEW __HISTORY__.published_sections AS
WITH heads AS MATERIALIZED (SELECT * FROM __HISTORY__.catalog_heads)
SELECT h.term_code::int strm, s.class_number::text class_number,
 s.campus_code campus, s.subject, s.catalog_number catalog,
 s.course_id::text course_id,s.offering_number::text offering,
 coalesce(nullif(trim(s.data->>'career'),''),CASE s.data->>'academicCareer'
   WHEN 'Undergraduate' THEN 'UGRD' WHEN 'Graduate' THEN 'GRAD'
   WHEN 'Professional' THEN 'PROF' WHEN 'Law' THEN 'LAW' END) career,
 (lower(coalesce(s.data->>'classStatus','')) IN ('cancelled','canceled','c')
 OR lower(coalesce(s.data->>'status','')) IN ('cancelled','canceled','c')
 OR lower(coalesce(s.data->>'enrollmentStatus','')) IN ('cancelled','canceled')) cancelled,
 s.term_code,s.last_seen_run
FROM heads h JOIN osu_catalog.section_snapshots s
 ON s.term_code=h.term_code AND s.last_seen_run=h.run_id
WHERE s.campus_code IN ('MNS','MRN','LMA','WST','NWK','COL')
 AND s.class_number::text ~ '^[0-9]+$' AND nullif(trim(s.catalog_number),'') IS NOT NULL;

CREATE OR REPLACE VIEW __HISTORY__.active_evaluations AS
SELECT n.strm,s.class_number::text class_number,s.campus_code campus,
 sub.code subject,c.catalog
FROM osu_eval.course c JOIN osu_eval.subject sub ON sub.id=c.subject_id
JOIN osu_eval.section s ON s.course_id=c.id JOIN osu_eval.term t ON t.id=s.term_id
CROSS JOIN LATERAL (SELECT ((t.calendar_year-1900)*10+
 CASE t.season WHEN 'SP' THEN 2 WHEN 'SU' THEN 4 WHEN 'AU' THEN 8 END)::int strm) n
WHERE NOT c.catalog_unknown AND nullif(trim(c.catalog),'') IS NOT NULL
 AND s.campus_code IN ('MNS','MRN','LMA','WST','NWK','COL')
 AND s.class_number::text ~ '^[0-9]+$' AND n.strm BETWEEN 1002 AND 1998
 AND (nullif(trim(t.osu_term_code),'') IS NULL OR trim(t.osu_term_code)=n.strm::text)
 AND EXISTS (SELECT 1 FROM osu_eval.evaluation e JOIN osu_eval.evaluation_source_state st
 ON st.evaluation_id=e.id WHERE e.section_id=s.id AND st.active);

-- The importer commits source activation and run completion together. An
-- older running import can finish after a newer one, so max(id) alone is
-- insufficient. Expose one marker without reading individual evaluations
-- or granting the web role access to the ingestion journal.
CREATE OR REPLACE VIEW __HISTORY__.evaluation_head AS
SELECT count(*) completed_runs, max(id) newest_id,
       extract(epoch FROM max(completed_at)) last_completion
FROM osu_eval.ingest_run WHERE status='completed';
