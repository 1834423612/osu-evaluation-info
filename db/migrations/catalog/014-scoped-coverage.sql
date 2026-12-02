-- Limit each aggregate to the run and term before it reads hot or packed section keys.
-- Neither coverage preflight nor the publication trigger needs the section JSON.
CREATE OR REPLACE FUNCTION osu_catalog.coverage_regressions(candidate uuid)
RETURNS TABLE(term_code text, campus_code text, subject text, previous_run uuid, previous_sections bigint, candidate_sections bigint)
LANGUAGE sql STABLE AS $$
  WITH baselines AS MATERIALIZED (
    SELECT term.term_code, (
      SELECT r.id
      FROM osu_catalog.snapshot_versions v
      JOIN osu_catalog.sync_runs r ON r.id = v.run_id
      WHERE v.published_at IS NOT NULL AND r.status = 'complete'
        AND r.id <> candidate AND r.terms ? term.term_code
      ORDER BY v.published_at DESC, r.id DESC
      LIMIT 1
    ) AS previous_run
    FROM osu_catalog.sync_runs staged
    CROSS JOIN LATERAL jsonb_array_elements_text(staged.terms) AS term(term_code)
    WHERE staged.id = candidate
  ), counts AS (
    SELECT b.term_code, b.previous_run, g.campus_code, g.subject,
      max(g.sections) FILTER (WHERE scope.is_previous) AS previous_sections,
      coalesce(max(g.sections) FILTER (WHERE NOT scope.is_previous), 0) AS candidate_sections
    FROM baselines b
    CROSS JOIN LATERAL (VALUES (b.previous_run, true), (candidate, false)) AS scope(run_id, is_previous)
    CROSS JOIN LATERAL (
      SELECT coalesce(s.campus_code, '') AS campus_code, coalesce(s.subject, '') AS subject,
        count(*) AS sections
      FROM osu_catalog.section_observations s
      WHERE s.last_seen_run = scope.run_id AND s.term_code = b.term_code
      GROUP BY ROLLUP (s.campus_code, s.subject)
    ) g
    WHERE b.previous_run IS NOT NULL
    GROUP BY b.term_code, b.previous_run, g.campus_code, g.subject
  )
  SELECT term_code, campus_code, subject, previous_run, previous_sections, candidate_sections
  FROM counts
  WHERE previous_sections > 0 AND CASE WHEN subject = '' THEN
    candidate_sections = 0 OR (candidate_sections < previous_sections * 0.8 AND previous_sections - candidate_sections >= 20)
  ELSE
    candidate_sections < previous_sections * 0.5 AND previous_sections - candidate_sections >= 10
  END
  ORDER BY term_code, campus_code, subject
$$;
