// Shared by serving code and database integration checks.
// A name match never verifies a person. Course-history requests also retain
// same-campus/course RMP profiles whose official teaching link is unconfirmed.
const confirmedProfiles = (history: number) => `selected_instructors AS (
  SELECT unnest($1::text[]) AS name_dot_number
  UNION
  SELECT name_dot_number FROM osu_rmp.instructor_course
  WHERE $${history}::boolean AND active AND campus_code=$2 AND course_key=$3
), confirmed AS (
  SELECT m.professor_id,m.name_dot_number,i.display_name,'verified'::text association
  FROM osu_rmp.professor_identity_map m
  JOIN osu_rmp.instructor_identity i USING(name_dot_number)
  JOIN osu_rmp.professor p ON p.legacy_id=m.professor_id AND p.active
  WHERE m.state='accepted' AND m.name_dot_number IN (SELECT name_dot_number FROM selected_instructors)
    AND (m.method='manual' OR m.evidence->'campus_codes' ? $2)
    AND EXISTS(SELECT 1 FROM osu_rmp.professor_school ps JOIN osu_rmp.school s ON s.legacy_id=ps.school_id
      WHERE ps.professor_id=p.legacy_id AND s.campus_code=$2)
)`;
const profiles = (
  history: number,
) => `${confirmedProfiles(history)}, matched AS (
  SELECT * FROM confirmed
  UNION ALL
  SELECT p.legacy_id,m.name_dot_number,concat_ws(' ',p.first_name,p.last_name),'unconfirmed'::text
  FROM osu_rmp.professor p
  LEFT JOIN osu_rmp.professor_identity_map m ON m.professor_id=p.legacy_id AND m.state='accepted'
  WHERE $${history}::boolean AND p.active
    AND EXISTS(SELECT 1 FROM osu_rmp.course_review_query r
      WHERE r.professor_id=p.legacy_id AND r.campus_code=$2 AND r.matched_course_key=$3)
    AND NOT EXISTS(SELECT 1 FROM confirmed c WHERE c.professor_id=p.legacy_id)
)`;

// Keep preview and paginated review payloads identical, including false and zero.
const reviewFields = (alias: string) => `
  'helpfulness',${alias}.helpful_rating,'clarity',${alias}.clarity_rating,
  'grade',${alias}.grade,'attendance',${alias}.attendance_mandatory,
  'textbook',${alias}.textbook_use,'online',${alias}.is_for_online_class,
  'forCredit',${alias}.is_for_credit,'thumbsUp',${alias}.thumbs_up_total,
  'thumbsDown',${alias}.thumbs_down_total,
  'teacherReply',CASE WHEN nullif(${alias}.teacher_note->>'comment','') IS NOT NULL THEN
    jsonb_build_object('comment',${alias}.teacher_note->>'comment','date',${alias}.teacher_note->>'createdAt') END`;

export const COURSE_SQL = `
  WITH ${profiles(6)}
  SELECT m.professor_id::text, m.name_dot_number, m.display_name, m.association,
    stats.review_count, stats.recent_review_count,
    stats.recent_quality, stats.recent_difficulty,
    stats.recent_quality_count, stats.recent_difficulty_count,
    stats.historical_difficulty, stats.historical_difficulty_count,
    stats.historical_quality, stats.historical_quality_count,
    stats.latest_review_date, stats.refreshed_at,
    coalesce(stats.reviews, '[]'::jsonb) AS reviews,
    coalesce(stats.top_tags, '[]'::jsonb) AS top_tags
  FROM matched m
  CROSS JOIN LATERAL (
    -- Resolve the manual overlay and compute dates/tags once per profile.
    -- Keep the campus, course and professor restriction inside this boundary.
    WITH scoped_reviews AS MATERIALIZED (
      SELECT r.legacy_id, r.review_date, r.updated_at, r.rating_tags,
        r.helpful_rating, r.clarity_rating, r.difficulty_rating, r.would_take_again,
        r.grade, r.attendance_mandatory, r.textbook_use, r.is_for_online_class,
        r.is_for_credit, r.thumbs_up_total, r.thumbs_down_total,
        CASE WHEN $5::boolean THEN r.comment END AS comment,
        CASE WHEN $5::boolean THEN r.teacher_note END AS teacher_note
      FROM osu_rmp.course_review_query r
      WHERE r.professor_id = m.professor_id AND r.matched_course_key = $3 AND r.campus_code = $2
    )
    SELECT counts.*,comments.reviews,tags.top_tags
    FROM (
      SELECT count(*)::int AS review_count,
        count(*) FILTER (WHERE r.review_date BETWEEN $4::date AND CURRENT_DATE)::int AS recent_review_count,
        avg(coalesce((r.helpful_rating + r.clarity_rating) / 2, r.helpful_rating, r.clarity_rating))
          FILTER (WHERE r.review_date BETWEEN $4::date AND CURRENT_DATE)::float8 AS recent_quality,
        avg(r.difficulty_rating)
          FILTER (WHERE r.review_date BETWEEN $4::date AND CURRENT_DATE)::float8 AS recent_difficulty,
        count(coalesce(r.helpful_rating, r.clarity_rating))
          FILTER (WHERE r.review_date BETWEEN $4::date AND CURRENT_DATE)::int AS recent_quality_count,
        count(r.difficulty_rating)
          FILTER (WHERE r.review_date BETWEEN $4::date AND CURRENT_DATE)::int AS recent_difficulty_count,
        avg(r.difficulty_rating) FILTER (
          WHERE r.difficulty_rating BETWEEN 1 AND 5
            AND (r.review_date <= CURRENT_DATE OR r.review_date IS NULL)
        )::float8 AS historical_difficulty,
        count(*) FILTER (
          WHERE r.difficulty_rating BETWEEN 1 AND 5
            AND (r.review_date <= CURRENT_DATE OR r.review_date IS NULL)
        )::int AS historical_difficulty_count,
        avg(coalesce((r.helpful_rating+r.clarity_rating)/2,r.helpful_rating,r.clarity_rating)) FILTER (
          WHERE coalesce((r.helpful_rating+r.clarity_rating)/2,r.helpful_rating,r.clarity_rating) BETWEEN 1 AND 5
            AND (r.review_date <= CURRENT_DATE OR r.review_date IS NULL)
        )::float8 AS historical_quality,
        count(*) FILTER (
          WHERE coalesce((r.helpful_rating+r.clarity_rating)/2,r.helpful_rating,r.clarity_rating) BETWEEN 1 AND 5
            AND (r.review_date <= CURRENT_DATE OR r.review_date IS NULL)
        )::int AS historical_quality_count,
        max(r.review_date)::text AS latest_review_date,
        max(r.updated_at)::text AS refreshed_at
      FROM scoped_reviews r
    ) counts
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'id', recent.legacy_id::text,
        'date', recent.review_date::text,
        'quality', coalesce((recent.helpful_rating + recent.clarity_rating) / 2,
          recent.helpful_rating, recent.clarity_rating),
        'difficulty', recent.difficulty_rating,
        'comment', coalesce(recent.comment, ''),
        'tags', recent.rating_tags,
        'wouldTakeAgain', recent.would_take_again,
        ${reviewFields("recent")}
      ) ORDER BY recent.review_date DESC NULLS LAST, recent.legacy_id DESC) AS reviews
      FROM (
        SELECT r.* FROM scoped_reviews r
        WHERE $5::boolean
        ORDER BY r.review_date DESC NULLS LAST, r.legacy_id DESC LIMIT 3
      ) recent
    ) comments ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('tag', ranked.tag, 'count', ranked.count)
        ORDER BY ranked.count DESC, ranked.tag) AS top_tags
      FROM (
        SELECT tag, count(*)::int AS count
        FROM scoped_reviews r
        CROSS JOIN LATERAL jsonb_array_elements_text(r.rating_tags) AS tag_values(tag)
        GROUP BY tag ORDER BY count DESC, tag LIMIT 8
      ) ranked
    ) tags ON true
  ) stats
  ORDER BY (m.association='verified') DESC, m.display_name, m.professor_id
`;

export function courseReviewPageSql(recent: boolean) {
  return `
  WITH ${confirmedProfiles(7)}, matching AS (
    -- Both course views only expose active reviews on active profiles.
    -- Their scoped rows already establish eligibility in history mode.
    SELECT r.* FROM osu_rmp.course_review_query r
    WHERE r.professor_id=$5::bigint AND r.matched_course_key=$3 AND r.campus_code=$2
      AND ($7::boolean OR EXISTS(SELECT 1 FROM confirmed c WHERE c.professor_id=$5::bigint))
      ${recent ? "AND r.review_date BETWEEN $8::date AND CURRENT_DATE" : ""}
  ), page AS (
    SELECT * FROM matching
    ORDER BY review_date DESC NULLS LAST, legacy_id DESC
    LIMIT $4::int OFFSET $6::int
  )
  SELECT (SELECT count(*)::int FROM matching) AS total,
    coalesce(jsonb_agg(jsonb_build_object(
      'id',page.legacy_id::text,'date',page.review_date::text,
      'quality',coalesce((page.helpful_rating+page.clarity_rating)/2,
        page.helpful_rating,page.clarity_rating),
      'difficulty',page.difficulty_rating,
      'comment',coalesce(page.comment,''),
      'tags',page.rating_tags,'wouldTakeAgain',page.would_take_again,
      ${reviewFields("page")}
    ) ORDER BY page.review_date DESC NULLS LAST,page.legacy_id DESC)
      FILTER (WHERE page.legacy_id IS NOT NULL),'[]'::jsonb) AS reviews
  FROM page
`;
}

export const REVIEW_PAGE_SQL = courseReviewPageSql(false);
