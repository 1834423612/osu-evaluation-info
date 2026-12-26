// Only detail requests return full histograms. Cards project per-term bands
// from the same grouping pass. Never expand individual marks.
const requested = `WITH wanted AS MATERIALIZED (
 SELECT split_part(code,' ',1) subject, split_part(code,' ',2) catalog
 FROM unnest($1::text[]) code
)`;
const match = `x.campus=$2 AND x.subject=w.subject AND x.catalog=w.catalog
 AND x.strm BETWEEN $3::int AND $4::int`;
// Only look up anchors whose sections disagree about the level of the same
// offering. Match the exact published generation. Multiple matches, even
// identical ones, cannot establish a unique catalog record.
const verifiedCatalog = `,
 ambiguous AS MATERIALIZED (
   SELECT code FROM catalog GROUP BY code
   HAVING count(DISTINCT course_id)=1 AND count(DISTINCT offering)>1
     AND bool_and(nullif(trim(course_id),'') IS NOT NULL AND
       nullif(trim(offering),'') IS NOT NULL AND nullif(trim(career),'') IS NOT NULL)
     AND count(DISTINCT (offering,career)) > count(DISTINCT offering)
 ), verified AS MATERIALIZED (
   SELECT a.*, p.course_career FROM (
     SELECT DISTINCT code,term,course_id,offering FROM catalog JOIN ambiguous USING(code)
   ) a JOIN heads h ON h.term_code=a.term
   CROSS JOIN LATERAL (
     SELECT CASE WHEN count(*)=1 THEN max(trim(data->>'academicCareer'))
       FILTER (WHERE jsonb_typeof(data->'academicCareer')='string') END AS course_career
     FROM (
       SELECT data FROM osu_catalog.course_snapshots c
       WHERE c.term_code=h.term_code AND c.last_seen_run=h.run_id
         AND c.campus_code=$2 AND c.subject=split_part(a.code,' ',1)
         AND c.catalog_number=split_part(a.code,' ',2)
         AND c.course_id=a.course_id AND c.offering_number=a.offering
       LIMIT 2
     ) matches
   ) p
 )
 SELECT c.*,v.course_career FROM catalog c
 LEFT JOIN verified v USING(code,term,course_id,offering)`;

export function stockSql(
  schema: string,
  card = false,
  verify = false,
  viewer = false,
  batch = false,
) {
  // Correlate archive lookups with the physical snapshot keys. Joining the
  // expanded UNION before filtering can scan every old publication.
  return (
    requested +
    `
 ,heads AS MATERIALIZED (
 SELECT term_code,run_id FROM ${schema}.catalog_heads WHERE term_code::int BETWEEN $3 AND $4
 ),keys AS MATERIALIZED (
 SELECT x.strm,x.class_number,x.subject,x.catalog,x.campus,x.disputed
 ${card ? ", x.grade_doc IS NOT NULL AND x.original_strm IS NULL graded" : ""}
 FROM wanted w JOIN ${schema}.section x ON ${match}
 )
 ${
   batch
     ? `, evaluations AS MATERIALIZED (
   SELECT e.strm,e.class_number,e.campus,e.subject,e.catalog
   FROM ${schema}.active_evaluations e
   WHERE e.strm BETWEEN $3 AND $4 AND (
     (e.strm,e.class_number) IN (SELECT strm,class_number FROM keys)
     OR (e.campus=$2 AND (e.subject,e.catalog) IN (SELECT subject,catalog FROM wanted))
   ) IS TRUE
 )`
     : ""
 }
 , live AS MATERIALIZED (
 SELECT c.strm,c.class_number,c.campus,c.subject,c.catalog,c.course_id,c.offering,c.career,true in_catalog
 FROM keys k
 JOIN heads a ON a.term_code=k.strm::text
 CROSS JOIN LATERAL (SELECT * FROM ${schema}.published_sections s
 WHERE s.term_code=a.term_code AND s.last_seen_run=a.run_id AND s.class_number=k.class_number OFFSET 0) c
 UNION ALL SELECT e.strm,e.class_number,e.campus,e.subject,e.catalog,NULL,NULL,NULL,false
 ${
   batch
     ? `FROM evaluations e`
     : `FROM keys k CROSS JOIN LATERAL (
   SELECT strm,class_number,campus,subject,catalog FROM ${schema}.active_evaluations ev
   WHERE ev.strm=k.strm AND ev.class_number=k.class_number OFFSET 0
 ) e`
 }
 ),catalog AS MATERIALIZED (
 SELECT c.subject||' '||c.catalog code,strm::text term,'catalog' kind,
 course_id,offering,career,bool_and(all_cancelled) cancelled,
 count(*) FILTER (WHERE ordinal=1)::int n,NULL::text disputed_key,NULL::text[] evaluation_keys
 ${card ? `,bool_or(cancelled AND (strm,class_number) IN (SELECT strm,class_number FROM keys WHERE graded)) cancelled_grade` : ""}
 FROM wanted w CROSS JOIN heads a
 -- Retain every identity for conflict checks, but count each physical class
 -- once within this campus, course code and term, even across offerings.
 CROSS JOIN LATERAL (SELECT s.*,bool_and(s.cancelled) OVER () all_cancelled,
 row_number() OVER (PARTITION BY s.class_number ORDER BY s.course_id,s.offering,s.career) ordinal
 FROM ${schema}.published_sections s
 WHERE s.term_code=a.term_code AND s.last_seen_run=a.run_id
 AND s.subject=w.subject AND s.catalog=w.catalog AND s.campus=$2 OFFSET 0) c
 GROUP BY c.subject,c.catalog,strm,course_id,offering,career
 )
 ${verify ? verifiedCatalog : "SELECT *,NULL::text AS course_career FROM catalog"}
 UNION ALL SELECT e.subject||' '||e.catalog,e.strm::text,'evaluation',NULL,NULL,NULL,false,
 count(DISTINCT e.class_number)::int,NULL,
 ${
   viewer
     ? `array_agg(DISTINCT e.strm::text||'/'||e.class_number)
 FILTER (WHERE (x.subject,x.catalog) IS DISTINCT FROM (e.subject,e.catalog)
 -- Imported disputes can have a documented code change. For live-only
 -- mismatches, only fractional padding could lead to a review decision.
 AND (x.disputed OR (x.subject=e.subject AND x.catalog LIKE '%.%'
      AND e.catalog LIKE '%.%' AND rtrim(x.catalog,'0')=rtrim(e.catalog,'0'))))`
     : "NULL::text[]"
 }
 ${card ? ",false" : ""},NULL FROM wanted w JOIN ${batch ? "evaluations" : schema + ".active_evaluations"} e
 ON e.subject=w.subject AND e.catalog=w.catalog
 ${viewer ? `LEFT JOIN ${schema}.section x ON x.strm=e.strm AND x.class_number=e.class_number AND x.campus=e.campus` : ""}
 WHERE e.campus=$2 AND e.strm BETWEEN $3 AND $4
 GROUP BY e.subject,e.catalog,e.strm
 UNION ALL
 -- A disappearing snapshot or evaluation cannot clear an import-time dispute.
 -- Apply the same course, offering and career comparison as reuse.sql.
 SELECT k.subject||' '||k.catalog,k.strm::text,'conflict',NULL,NULL,NULL,false,0,
 k.strm::text||'/'||k.class_number,NULL::text[] ${card ? ",false" : ""},NULL
 FROM keys k WHERE k.disputed OR (k.strm,k.class_number) IN (
   SELECT l.strm,l.class_number FROM live l JOIN keys origin USING(strm,class_number)
   GROUP BY l.strm,l.class_number
   HAVING bool_or((l.campus,l.subject,l.catalog) IS DISTINCT FROM
                  (origin.campus,origin.subject,origin.catalog))
     OR count(DISTINCT (l.course_id,l.offering,l.career)) FILTER (WHERE l.in_catalog)>1
 )`
  );
}
export function factsSql(
  schema: string,
  detail: boolean,
  card = false,
  reviewed = false,
) {
  // Aggregate inside each requested course. This bounds the number of
  // rows sorted together and keeps unused import metadata out of the sort.
  const columns = `x.strm,x.grade_doc,x.schedule_doc,x.enrolled,x.original_strm
   ${detail ? ",x.capacity,x.locator" : ""}
   ${detail || card ? ",x.grade_total,x.counts" : ""}`;
  return (
    requested +
    (reviewed
      ? `, released AS MATERIALIZED (
      SELECT a.code,split_part(a.key,'/',1)::int strm,split_part(a.key,'/',2) class_number
      FROM jsonb_to_recordset($8::jsonb) AS a(key text,code text)
    )`
      : "") +
    `,
 groups AS (
 SELECT $2::text campus,w.subject,w.catalog,g.*
 FROM wanted w CROSS JOIN LATERAL (
 WITH hits AS NOT MATERIALIZED (
 SELECT ${columns} FROM ${schema}.section x WHERE ${match}
 AND NOT x.disputed AND NOT ((x.strm::text||'/'||x.class_number)=ANY($7::text[]))
 AND (NOT $5::boolean OR x.original_strm IS NULL OR x.schedule_doc IS NOT NULL)
 ${
   reviewed
     ? `UNION ALL
 -- Held keys are excluded above even when both spellings were requested.
 SELECT ${columns} FROM released a
 JOIN ${schema}.section x ON x.strm=a.strm AND x.class_number=a.class_number
 WHERE a.code=w.subject||' '||w.catalog AND x.campus=$2
 AND x.strm BETWEEN $3 AND $4 AND x.original_strm IS NULL`
     : ""
 }
 )
 SELECT strm,count(*)::int sections,count(schedule_doc)::int listed,
 count(*) FILTER(WHERE enrolled>0)::int pos,count(*) FILTER(WHERE enrolled=0)::int zeros,
 count(grade_doc) FILTER(WHERE NOT $5 OR original_strm IS NULL)::int graded,
 bool_or(original_strm IS NOT NULL AND NOT $5) inferred,
 array_agg(DISTINCT d.url) FILTER(WHERE d.url IS NOT NULL) grade,
 array_agg(DISTINCT s.url) FILTER(WHERE s.url IS NOT NULL) schedule
 ${
   detail
     ? `,CASE WHEN count(enrolled)=count(schedule_doc) THEN sum(enrolled)::int END scheduled,
 CASE WHEN count(h.capacity)=count(schedule_doc) THEN sum(h.capacity)::int END places,
 max(original_strm) FILTER(WHERE NOT $5)::text original,
 array_agg(DISTINCT locator ORDER BY locator) FILTER(WHERE locator IS NOT NULL) locators`
     : ""
 }
 ${
   detail || card
     ? `,sum(grade_total) FILTER(WHERE d.url IS NOT NULL)::int total,
 json_agg(json_build_array(d.labels,h.counts)) FILTER(WHERE d.url IS NOT NULL) bins`
     : ""
 }
 FROM hits h LEFT JOIN ${schema}.source d ON h.grade_doc=d.doc AND (NOT $5 OR h.original_strm IS NULL)
 LEFT JOIN ${schema}.source s ON h.schedule_doc=s.doc GROUP BY h.strm
 ) g
 ), eari AS (
 SELECT e.*,d.url FROM wanted w CROSS JOIN LATERAL (
 SELECT x.* FROM ${schema}.enrollment x WHERE ${match} OFFSET 0) e
 JOIN ${schema}.source d ON e.doc=d.doc AND d.eari_check='equal'
 WHERE NOT $6::boolean OR right(d.url,4)::int <= $4
 ), combined AS (
 SELECT subject||' '||catalog code,strm::text term,campus,subject,catalog,strm,
 sections,listed,pos,zeros,graded,inferred,grade,schedule,e.url eari
 ${detail || card ? ",total,bins" : ""}
 ${detail ? ",scheduled,places,original,locators,enrolled_sections,enrollment,e.capacity,basis,row_no" : ""}
 FROM groups g FULL JOIN eari e USING(campus,subject,catalog,strm))
 SELECT b.* ${detail ? ",t.title,t.url bulletin,t.locator title_locator,t.companion->>'url' campus_url,t.companion->>'locator' campus_locator" : ""}
 FROM combined b ${detail ? `LEFT JOIN ${schema}.title t USING(campus,subject,catalog,strm)` : ""}`
  );
}
