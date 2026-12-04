// These fields already ship through the unauthenticated public profile API.
// A scoped AI reader can reuse this strict subset without exposing mappings.
export const PUBLIC_RMP_PROFILE_SOURCE_SQL = {
  id: "p.legacy_id::text",
  name: "concat_ws(' ',p.first_name,p.last_name)",
  department: "coalesce(p.department,'')",
  active: "p.active",
  updatedAt: "p.updated_at::text",
} as const;
export const PUBLIC_RMP_REVIEW_SOURCE_SQL = {
  id: "legacy_id::text",
  course: "coalesce(class_name,'')",
  date: "osu_rmp.review_day(date_text)::text",
  comment: "coalesce(comment,'')",
  active: "active",
} as const;
const publicProfileFields = Object.entries(PUBLIC_RMP_PROFILE_SOURCE_SQL)
  .map(([key, sql]) => `${sql} AS "${key}"`)
  .join(",");
const publicReviewFields = Object.entries(PUBLIC_RMP_REVIEW_SOURCE_SQL)
  .map(([key, sql]) => `'${key}',${sql}`)
  .join(",");
// Raw source profiles stay accessible independently of identity reconciliation.
export const PROFILE_RATING_FIELDS = `p.avg_rating::float8 quality,p.avg_difficulty::float8 difficulty,
  p.would_take_again_percent::float8 "wouldTakeAgain",p.num_ratings "sourceReviewCount"`;
export const LIBRARY_PROFILE_FIELDS = `${publicProfileFields},${PROFILE_RATING_FIELDS},
  p.rating_tags tags,p.ratings_distribution distribution,
  m.name_dot_number username,i.display_name "officialName",
  ARRAY(SELECT DISTINCT s.campus_code FROM osu_rmp.professor_school ps JOIN osu_rmp.school s ON s.legacy_id=ps.school_id WHERE ps.professor_id=p.legacy_id ORDER BY s.campus_code) campuses,
  (SELECT count(*)::int FROM osu_rmp.review r WHERE r.professor_id=p.legacy_id) "storedReviewCount",
  (SELECT count(*)::int FROM osu_rmp.review r WHERE r.professor_id=p.legacy_id AND NOT r.active) "archivedReviewCount"`;
export const LIBRARY_PROFILE_JOINS = `FROM osu_rmp.professor p
  LEFT JOIN osu_rmp.professor_identity_map m ON m.professor_id=p.legacy_id AND m.state='accepted'
  LEFT JOIN osu_rmp.instructor_identity i USING(name_dot_number)`;
// Match each source once per query token. A profile-correlated review view made
// a name search rebuild the same course joins thousands of times.
export const LIBRARY_SEARCH_SQL = `WITH tokens AS MATERIALIZED (
  SELECT token,n FROM unnest($3::text[]) WITH ORDINALITY t(token,n)
), hits AS MATERIALIZED (
  SELECT p.legacy_id professor_id,t.n,CASE
    WHEN lower(p.first_name||' '||p.last_name)=lower(array_to_string($3::text[],' '))
      OR lower(p.last_name||' '||p.first_name)=lower(array_to_string($3::text[],' '))
      OR lower(coalesce(m.name_dot_number,''))=lower(array_to_string($3::text[],' '))
      OR p.legacy_id::text=array_to_string($3::text[],' ') THEN 500
    WHEN (coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')) ILIKE '%'||t.token||'%' ESCAPE '\\' THEN 150
    WHEN coalesce(m.name_dot_number,'') ILIKE '%'||t.token||'%' ESCAPE '\\' THEN 140
    ELSE 40 END score
  ${LIBRARY_PROFILE_JOINS} CROSS JOIN tokens t
  WHERE (coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')||' '||coalesce(p.department,'')) ILIKE '%'||t.token||'%' ESCAPE '\\'
    OR coalesce(m.name_dot_number,'') ILIKE '%'||t.token||'%' ESCAPE '\\'
    OR p.legacy_id::text ILIKE '%'||t.token||'%' ESCAPE '\\'
  UNION ALL
  SELECT p.legacy_id,t.n,30 FROM osu_rmp.professor p CROSS JOIN tokens t
    WHERE regexp_replace(p.course_codes::text,'[^[:alnum:].]','','g') ILIKE '%'||regexp_replace(t.token,'[ -]','','g')||'%' ESCAPE '\\'
  UNION ALL
  SELECT cm.professor_id,t.n,80 FROM osu_rmp.course_identity_match cm CROSS JOIN tokens t
    WHERE cm.state='accepted' AND ($1='ALL' OR cm.campus_code=$1)
      AND cm.course_key ILIKE '%'||t.token||'%' ESCAPE '\\'
      AND NOT EXISTS(SELECT 1 FROM osu_rmp.course_decision d WHERE d.professor_id=cm.professor_id
        AND d.campus_code=cm.campus_code AND d.raw_course_token=cm.raw_course_token)
  UNION ALL
  SELECT d.professor_id,t.n,90 FROM osu_rmp.course_decision d CROSS JOIN tokens t
    WHERE d.action='bind' AND ($1='ALL' OR d.campus_code=$1) AND d.course_key ILIKE '%'||t.token||'%' ESCAPE '\\'
  UNION ALL
  SELECT DISTINCT r.professor_id,t.n,70 FROM osu_rmp.review_query r CROSS JOIN tokens t
    JOIN osu_rmp.professor_school ps ON ps.professor_id=r.professor_id
    JOIN osu_rmp.school s ON s.legacy_id=ps.school_id
    WHERE ($1='ALL' OR s.campus_code=$1) AND r.course_key ILIKE '%'||t.token||'%' ESCAPE '\\'
      AND NOT EXISTS(SELECT 1 FROM osu_rmp.course_decision d WHERE d.professor_id=r.professor_id
        AND d.campus_code=s.campus_code AND d.raw_course_token=osu_rmp.review_course_token(r.class_name))
  UNION ALL
  SELECT DISTINCT r.professor_id,t.n,20 FROM osu_rmp.review r CROSS JOIN tokens t
    WHERE coalesce(r.class_name,'') ILIKE '%'||t.token||'%' ESCAPE '\\'
), best AS (
  SELECT professor_id,n,max(score) score FROM hits GROUP BY professor_id,n
), matching AS MATERIALIZED (
  SELECT professor_id,sum(score) score FROM best GROUP BY professor_id HAVING count(*)=cardinality($3::text[])
), selected AS MATERIALIZED (
  SELECT p.legacy_id,coalesce(matching.score,0) relevance,count(*) OVER()::int total ${LIBRARY_PROFILE_JOINS}
  LEFT JOIN matching ON matching.professor_id=p.legacy_id
  WHERE ($1='ALL' OR EXISTS(SELECT 1 FROM osu_rmp.professor_school ps JOIN osu_rmp.school s ON s.legacy_id=ps.school_id WHERE ps.professor_id=p.legacy_id AND s.campus_code=$1))
    AND ($2='all' OR ($2='verified')=(m.name_dot_number IS NOT NULL))
    AND (cardinality($3::text[])=0 OR matching.professor_id IS NOT NULL)
  ORDER BY relevance DESC,p.active DESC,p.num_ratings DESC,p.last_name,p.first_name,p.legacy_id
  LIMIT $4 OFFSET $5
) SELECT ${LIBRARY_PROFILE_FIELDS},selected.total FROM selected JOIN osu_rmp.professor p USING(legacy_id)
  LEFT JOIN osu_rmp.professor_identity_map m ON m.professor_id=p.legacy_id AND m.state='accepted'
  LEFT JOIN osu_rmp.instructor_identity i USING(name_dot_number)
  ORDER BY selected.relevance DESC,p.active DESC,p.num_ratings DESC,p.last_name,p.first_name,p.legacy_id`;
const courseLabelRatings = `count(*)::int count,
  avg(coalesce((helpful_rating+clarity_rating)/2,helpful_rating,clarity_rating)) FILTER(WHERE active)::float8 quality,
  avg(difficulty_rating) FILTER(WHERE active)::float8 difficulty`;
export const LIBRARY_COURSES_SQL = `SELECT btrim(coalesce(class_name,'')) code,${courseLabelRatings},
  count(*) FILTER(WHERE active)::int "activeCount"
  FROM osu_rmp.review WHERE professor_id=$1::bigint GROUP BY 1 ORDER BY count(*) DESC,1`;
export const LIBRARY_REVIEWS_SQL = `WITH matching AS (
  SELECT * FROM osu_rmp.review WHERE professor_id=$1::bigint AND ($2::text IS NULL OR btrim(coalesce(class_name,''))=$2)
), page AS (SELECT * FROM matching ORDER BY osu_rmp.review_day(date_text) DESC NULLS LAST,legacy_id DESC LIMIT $3 OFFSET $4)
  SELECT (SELECT count(*)::int FROM matching) total,coalesce(jsonb_agg(jsonb_build_object(
    ${publicReviewFields},
    'quality',coalesce((helpful_rating+clarity_rating)/2,helpful_rating,clarity_rating),'difficulty',difficulty_rating,
    'helpfulness',helpful_rating,'clarity',clarity_rating,
    'tags',osu_rmp.tag_array(rating_tags),
    'wouldTakeAgain',would_take_again,'grade',grade,'attendance',attendance_mandatory,
    'textbook',textbook_use,'online',is_for_online_class,'forCredit',is_for_credit,
    'thumbsUp',thumbs_up_total,'thumbsDown',thumbs_down_total,
    'teacherReply',CASE WHEN nullif(teacher_note->>'comment','') IS NOT NULL THEN jsonb_build_object('comment',teacher_note->>'comment','date',teacher_note->>'createdAt') END
  ) ORDER BY osu_rmp.review_day(date_text) DESC NULLS LAST,legacy_id DESC),'[]'::jsonb) reviews FROM page`;

export const LIBRARY_SUPPLEMENTS_SQL = `SELECT source_key AS key,
  coalesce(payload#>>'{record,course}','') course,coalesce(payload#>>'{record,comment}','') comment,
  payload#>>'{record,date}' date,
  CASE WHEN jsonb_typeof(payload#>'{record,quality}')='number' THEN (payload#>>'{record,quality}')::float8 END quality,
  CASE WHEN jsonb_typeof(payload#>'{record,difficulty}')='number' THEN (payload#>>'{record,difficulty}')::float8 END difficulty
  FROM osu_rmp.legacy_supplement WHERE kind='review' AND matched_review_id IS NULL AND professor_id=$1::bigint
  AND ($2::text IS NULL OR btrim(coalesce(payload#>>'{record,course}',''))=$2)
  ORDER BY source_key LIMIT 1000`;

// The catalog's compact profile lookup reads names only, independently of course or review matches.
export const LIBRARY_NAME_SEARCH_SQL = `WITH names AS (
  SELECT p.legacy_id::text id, concat_ws(' ',p.first_name,p.last_name) name,
    coalesce(p.department,'') department, m.name_dot_number username, p.active, p.num_ratings,
    regexp_split_to_array(lower(concat_ws(' ',p.first_name,p.last_name)), '[[:space:][:punct:]]+') words
  FROM osu_rmp.professor p
  LEFT JOIN osu_rmp.professor_identity_map m ON m.professor_id=p.legacy_id AND m.state='accepted'
  WHERE $1='ALL' OR EXISTS (
    SELECT 1 FROM osu_rmp.professor_school ps JOIN osu_rmp.school s ON s.legacy_id=ps.school_id
    WHERE ps.professor_id=p.legacy_id AND s.campus_code=$1
  )
)
SELECT id,name,department,username FROM names
WHERE NOT EXISTS (
  SELECT 1 FROM unnest($2::text[]) token WHERE NOT EXISTS (
    SELECT 1 FROM unnest(words) word WHERE starts_with(word,token)
  )
)
ORDER BY (words=$2::text[]) DESC, (words @> $2::text[]) DESC, active DESC, num_ratings DESC NULLS LAST, name, id
LIMIT 4`;

// Accepted identity links are independent of the campus or course on a particular review.
// The three raw review labels link to the library's exact, trimmed course filter.
export const ROSTER_PROFILES_SQL = `SELECT p.legacy_id::text id, m.name_dot_number username,
  concat_ws(' ',p.first_name,p.last_name) name, coalesce(p.department,'') department,
  p.active,${PROFILE_RATING_FIELDS},
  ARRAY(SELECT DISTINCT s.campus_code FROM osu_rmp.professor_school ps
    JOIN osu_rmp.school s ON s.legacy_id=ps.school_id
    WHERE ps.professor_id=p.legacy_id ORDER BY s.campus_code) campuses,
  coalesce((SELECT jsonb_agg(to_jsonb(labels) ORDER BY labels.count DESC, labels.code)
    FROM (SELECT btrim(r.class_name) code,${courseLabelRatings} FROM osu_rmp.review r
      WHERE r.professor_id=p.legacy_id AND length(btrim(r.class_name)) BETWEEN 1 AND 100
      GROUP BY btrim(r.class_name) ORDER BY count(*) DESC, btrim(r.class_name) LIMIT 3) labels
  ),'[]'::jsonb) courses
  FROM osu_rmp.professor_identity_map m JOIN osu_rmp.professor p ON p.legacy_id=m.professor_id
  WHERE m.state='accepted' AND m.name_dot_number=ANY($1::text[])
  ORDER BY m.name_dot_number,p.active DESC,p.num_ratings DESC,p.legacy_id`;
