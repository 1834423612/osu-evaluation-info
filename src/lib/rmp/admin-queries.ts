import { rmpAdminTable } from "./admin-namespace.ts";
import type { AdminFilters } from "./admin-input.ts";

const keyColumns = "professor_id,campus_code,raw_course_token";
function recordsSQL(env: NodeJS.ProcessEnv, keys?: "requested" | "page") {
  const decisions = rmpAdminTable("course_decision", env);
  const source = keys
    ? `FROM ${keys} k
       LEFT JOIN osu_rmp.course_identity_match m ON (m.professor_id,m.campus_code,m.raw_course_token)=(k.professor_id,k.campus_code,k.raw_course_token)
       LEFT JOIN ${decisions} d ON (d.professor_id,d.campus_code,d.raw_course_token)=(k.professor_id,k.campus_code,k.raw_course_token)
       WHERE m.professor_id IS NOT NULL OR d.professor_id IS NOT NULL`
    : `FROM osu_rmp.course_identity_match m FULL JOIN ${decisions} d USING(${keyColumns})`;
  return `SELECT coalesce(m.professor_id,d.professor_id) professor_id,coalesce(m.campus_code,d.campus_code) campus_code,
      coalesce(m.raw_course_token,d.raw_course_token) raw_course_token,m.course_key automatic_course_key,
      m.professor_id IS NOT NULL source_present,coalesce(m.state,'stale') automatic_state,coalesce(m.reason,'source_missing') reason,
      coalesce(m.candidates,'[]'::jsonb) candidates,coalesce(m.evidence,'{}'::jsonb) evidence,
      CASE d.action WHEN 'bind' THEN 'bound' WHEN 'unbind' THEN 'unbound' WHEN 'reject' THEN 'rejected' ELSE coalesce(m.state,'stale') END state,
      CASE WHEN d.action='bind' THEN d.course_key WHEN d.action IS NULL THEN m.course_key END course_key,
      CASE WHEN d.action IS NULL THEN 'unreviewed' WHEN d.decided_by LIKE 'ai:%' THEN 'ai' ELSE 'reviewed' END review_state,
      d.action,d.reason manual_reason,d.evidence_urls,coalesce(d.version,0) version,
      coalesce(d.updated_at,m.updated_at)::text updated_at ${source}`;
}
function withProfessor(records: "records" | "page_records") {
  return `SELECT r.*,p.first_name,p.last_name,p.department,i.name_dot_number,coalesce(i.state,'missing') identity_state
    FROM ${records} r JOIN osu_rmp.professor p ON p.legacy_id=r.professor_id
    LEFT JOIN osu_rmp.professor_identity_map i ON i.professor_id=r.professor_id AND i.state='accepted'`;
}
export function adminRowsSQL(
  env: NodeJS.ProcessEnv = process.env,
  scope?: "selected" | "detail",
) {
  const requested =
    scope === "selected"
      ? "SELECT * FROM jsonb_to_recordset($1::jsonb) AS k(professor_id bigint,campus_code text,raw_course_token text)"
      : "SELECT $1::bigint professor_id, $2::text campus_code, $3::text raw_course_token";
  return `WITH ${scope ? `requested AS (${requested}),` : ""} records AS (${recordsSQL(env, scope && "requested")}),
    rows AS (${withProfessor("records")})`;
}
export const adminRowFields = `professor_id::text AS "professorId",concat_ws(' ',first_name,last_name) AS name,
  coalesce(department,'') department,campus_code campus,raw_course_token token,course_key AS "courseKey",state,reason,candidates,evidence,
  automatic_state AS "automaticState", automatic_course_key AS "automaticCourseKey", source_present AS "sourcePresent",
  CASE WHEN action IS NULL THEN 'automatic' ELSE 'manual' END AS "mappingSource",
  review_state AS "reviewState",version,manual_reason AS "manualReason",coalesce(evidence_urls,'[]'::jsonb) AS "evidenceUrls",updated_at AS "updatedAt",
  name_dot_number username,identity_state AS "identityState"`;
export const adminSourceFingerprint = (alias: string) =>
  `encode(sha256(convert_to(
    coalesce((SELECT jsonb_build_array(p.first_name,p.last_name,p.department,p.course_codes,p.active,p.updated_at)::text
      FROM osu_rmp.professor p WHERE p.legacy_id=${alias}.professor_id),'')||'|'||
    coalesce((SELECT jsonb_agg(to_jsonb(im) ORDER BY im.name_dot_number)::text FROM osu_rmp.professor_identity_map im
      WHERE im.professor_id=${alias}.professor_id AND im.state='accepted'),'[]')||'|'||
    coalesce((SELECT jsonb_agg(jsonb_build_array(ic.name_dot_number,ic.source,ic.source_record_key,ic.campus_code,
        ic.course_key,ic.subject,ic.catalog_number,ic.latest_term,ic.active,ic.last_seen_at)
        ORDER BY ic.name_dot_number,ic.source,ic.source_record_key)::text
      FROM osu_rmp.instructor_course ic WHERE ic.source IN ('official_catalog','official_evaluation')
        AND EXISTS(SELECT 1 FROM osu_rmp.professor_identity_map im WHERE im.professor_id=${alias}.professor_id
          AND im.state='accepted' AND im.name_dot_number=ic.name_dot_number)),'[]')||'|'||
    coalesce((SELECT string_agg(rv.legacy_id::text||':'||coalesce(rv.updated_at::text,'')||':'||rv.active::text,',' ORDER BY rv.legacy_id)
      FROM osu_rmp.review rv WHERE rv.professor_id=${alias}.professor_id
        AND osu_rmp.review_course_token(rv.class_name)=${alias}.raw_course_token),''),'UTF8')),'hex')`;

export const reviewCountSQL = (
  alias: string,
) => `(SELECT count(*)::int FROM osu_rmp.review rv
  WHERE rv.professor_id=${alias}.professor_id AND rv.active AND osu_rmp.review_course_token(rv.class_name)=${alias}.raw_course_token)`;

const sortColumns = {
  priority:
    "CASE WHEN r.state IN ('bound','accepted') THEN 2 WHEN r.state IN ('unbound','rejected') THEN 1 ELSE 0 END",
  professor: "lower(concat_ws(' ',first_name,last_name))",
  campus: "campus_code",
  token: "raw_course_token",
  courseKey: "course_key",
  state: "r.state",
  updatedAt: "r.updated_at",
} satisfies Record<AdminFilters["sort"], string>;

export function adminListSQL(
  sort: AdminFilters["sort"] = "priority",
  direction: AdminFilters["direction"] = "asc",
) {
  const order = `sort_value ${direction === "desc" ? "DESC" : "ASC"} NULLS LAST,professor_id,campus_code,raw_course_token`;
  const courseMatch = (term: string, titleKeys: string) =>
    `(concat_ws(' ',raw_course_token,course_key,automatic_course_key,candidates::text) ILIKE '%'||replace(${term},' ','')||'%' ESCAPE '\\'
      OR course_key=ANY(${titleKeys}) OR automatic_course_key=ANY(${titleKeys}) OR candidates ?| ${titleKeys})`;
  const professorMatch = (term: string) =>
    `concat_ws(' ',first_name,last_name,name_dot_number,r.professor_id::text) ILIKE '%'||${term}||'%' ESCAPE '\\'`;
  return `WITH records AS (${recordsSQL(process.env)}), published AS MATERIALIZED (
    SELECT DISTINCT ON(t.code) v.run_id,t.code FROM osu_catalog.snapshot_versions v
    JOIN osu_catalog.sync_runs s ON s.id=v.run_id AND s.status='complete'
    CROSS JOIN LATERAL jsonb_array_elements_text(s.terms) t(code)
    WHERE v.published_at IS NOT NULL AND ($1<>'' OR $8<>'') ORDER BY t.code,v.published_at DESC,v.run_id
  ), titles AS (
    SELECT c.campus_code, array_agg(DISTINCT replace(c.subject,'-','')||c.catalog_number)
      FILTER (WHERE $1<>'' AND c.title ILIKE '%'||$1||'%' ESCAPE '\\') course_keys,
      array_agg(DISTINCT replace(c.subject,'-','')||c.catalog_number)
      FILTER (WHERE $8<>'' AND c.title ILIKE '%'||$8||'%' ESCAPE '\\') query_keys
    FROM published p CROSS JOIN LATERAL (
      SELECT campus_code,subject,catalog_number,title FROM osu_catalog.course_snapshots
      WHERE last_seen_run=p.run_id AND term_code=p.code OFFSET 0
    ) c
    WHERE ($4='ALL' OR c.campus_code=$4) AND (($1<>'' AND c.title ILIKE '%'||$1||'%' ESCAPE '\\')
       OR ($8<>'' AND c.title ILIKE '%'||$8||'%' ESCAPE '\\')) GROUP BY c.campus_code
  ), matching AS MATERIALIZED (
    SELECT r.professor_id,r.campus_code,r.raw_course_token,${sortColumns[sort]} sort_value
    FROM records r LEFT JOIN titles USING(campus_code)
    LEFT JOIN osu_rmp.professor p ON p.legacy_id=r.professor_id
      AND ($2<>'' OR $5<>'' OR $8<>'' OR ${sort === "professor" ? "true" : "false"})
    LEFT JOIN osu_rmp.professor_identity_map i ON i.professor_id=r.professor_id AND i.state='accepted' AND ($2<>'' OR $8<>'')
    WHERE ($1='' OR ${courseMatch("$1", "titles.course_keys")})
      AND ($2='' OR ${professorMatch("$2")})
      AND ($3='all' OR ($3='pending' AND r.state IN ('ambiguous','unresolved','stale')) OR r.state=$3)
      AND ($9='all' OR r.review_state=$9)
      AND ($4='ALL' OR campus_code=$4)
      AND ($5='' OR concat_ws(' ',department,r.evidence::text,manual_reason) ILIKE '%'||$5||'%' ESCAPE '\\'
        OR EXISTS(SELECT 1 FROM osu_rmp.review rv WHERE rv.professor_id=r.professor_id
          AND osu_rmp.review_course_token(rv.class_name)=r.raw_course_token AND rv.comment ILIKE '%'||$5||'%' ESCAPE '\\'))
      AND ($8='' OR ${professorMatch("$8")} OR ${courseMatch("$8", "titles.query_keys")})
  ), page AS MATERIALIZED (SELECT * FROM matching ORDER BY ${order} LIMIT $6 OFFSET $7),
    page_records AS (${recordsSQL(process.env, "page")}), details AS (${withProfessor("page_records")})
  SELECT (SELECT count(*)::int FROM matching) total,
    coalesce(jsonb_agg(to_jsonb(items)-'position' ORDER BY position),'[]'::jsonb) items
    FROM (SELECT ${adminRowFields},${reviewCountSQL("details")} AS "reviewCount",
      ${adminSourceFingerprint("details")} AS "sourceFingerprint",row_number() OVER(ORDER BY ${order}) position
      FROM details JOIN page USING(${keyColumns})) items`;
}
