-- Apply within the collector transaction after evaluations.sql.
CREATE TABLE IF NOT EXISTS osu_eval.ssle_release (
    term_label text PRIMARY KEY,
    expected_date date NOT NULL,
    first_detected_at timestamptz,
    synced_at timestamptz,
    row_count integer,
    course_count integer,
    CHECK (
        (synced_at IS NULL AND row_count IS NULL AND course_count IS NULL)
        OR (synced_at IS NOT NULL AND first_detected_at IS NOT NULL
            AND synced_at >= first_detected_at AND row_count IS NOT NULL
            AND course_count IS NOT NULL AND course_count BETWEEN 1 AND row_count)
    )
);

-- Registrar report day in America/New_York. Never move any timestamps on retry.
INSERT INTO osu_eval.ssle_release (term_label, expected_date)
VALUES ('AU 26', DATE '2026-12-22')
ON CONFLICT (term_label) DO NOTHING;
