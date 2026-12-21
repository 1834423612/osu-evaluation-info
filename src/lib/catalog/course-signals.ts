// Aggregate in PostgreSQL. Only active evaluations and confirmed review mappings.
export const courseEvaluationSql = `
 SELECT subj.code AS subject,c.catalog,e.instrument,t.label AS term,t.sort_key AS term_sort_key,
 sum(e.n_responses)::int AS responses,sum(e.invited_count)::int AS invited,
 sum(e.rating*e.n_responses)::float8 AS weighted_rating_total,count(*)::int AS records
 FROM osu_eval.subject subj
 JOIN osu_eval.course c ON c.subject_id=subj.id
 JOIN osu_eval.section sec ON sec.course_id=c.id
 JOIN osu_eval.term t ON t.id=sec.term_id
 JOIN osu_eval.evaluation e ON e.section_id=sec.id
 WHERE sec.campus_code=$1 AND EXISTS(SELECT 1 FROM osu_eval.evaluation_source_state state WHERE state.evaluation_id=e.id AND state.active)
 GROUP BY subj.code,c.catalog,e.instrument,t.label,t.sort_key`;

export const matchedReviewSql = `
 WITH verified AS (
 SELECT r.matched_course_key AS code, coalesce((r.helpful_rating+r.clarity_rating)/2.0,r.helpful_rating,r.clarity_rating) AS quality,r.difficulty_rating AS difficulty
 FROM osu_rmp.course_review_query r
 JOIN osu_rmp.professor p ON p.legacy_id=r.professor_id AND p.active
 WHERE r.campus_code=$1 AND r.review_date BETWEEN current_date-interval '2 years' AND current_date
 AND EXISTS(SELECT 1 FROM osu_rmp.professor_school ps JOIN osu_rmp.school s ON s.legacy_id=ps.school_id WHERE ps.professor_id=p.legacy_id AND s.campus_code=$1)
 AND EXISTS(SELECT 1 FROM osu_rmp.professor_identity_map m
 JOIN osu_rmp.instructor_identity i USING(name_dot_number)
 JOIN osu_rmp.instructor_course ic USING(name_dot_number)
 WHERE m.professor_id=p.legacy_id AND m.state='accepted' AND (m.method='manual' OR m.evidence->'campus_codes' ? $1)
 AND ic.active AND ic.campus_code=$1 AND ic.course_key=r.matched_course_key)
 )
 SELECT code,round(avg(quality)::numeric,2)::float8 AS quality,count(quality)::int AS reviews,
 round(avg(difficulty)::numeric,2)::float8 AS difficulty,count(difficulty)::int AS reports
 FROM (SELECT code,CASE WHEN quality BETWEEN 1 AND 5 THEN quality END quality,
 CASE WHEN difficulty BETWEEN 1 AND 5 THEN difficulty END difficulty FROM verified) v
 WHERE quality IS NOT NULL OR difficulty IS NOT NULL GROUP BY code`;
