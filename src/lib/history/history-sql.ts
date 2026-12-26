// Only detail requests return full histograms. Cards need grouped counts
// from at most one prior term per course. Never expand individual marks.
const requested = `WITH wanted AS MATERIALIZED (
 SELECT split_part(code,' ',1) subject, split_part(code,' ',2) catalog
 FROM unnest($1::text[]) code
)`;
const match = `x.campus=$2 AND x.subject=w.subject AND x.catalog=w.catalog
 AND x.strm BETWEEN $3::int AND $4::int`;
export function stockSql(schema: string) {
  // Correlate both lookups with the physical snapshot keys. Joining the
  // expanded UNION before filtering can scan every old publication.
  return (
    requested +
    `
 ,heads AS MATERIALIZED (
 SELECT term_code,run_id FROM ${schema}.catalog_heads WHERE term_code::int BETWEEN $3 AND $4
 ),keys AS MATERIALIZED (
 SELECT x.strm,x.class_number,x.subject,x.catalog,x.campus,x.disputed
 FROM wanted w JOIN ${schema}.section x ON ${match}
 ), live AS MATERIALIZED (
 SELECT c.strm,c.class_number,c.campus,c.subject,c.catalog,c.course_id,c.offering,c.career,true in_catalog
 FROM keys k
 JOIN heads a ON a.term_code=k.strm::text
 CROSS JOIN LATERAL (SELECT * FROM ${schema}.published_sections s
 WHERE s.term_code=a.term_code AND s.last_seen_run=a.run_id AND s.class_number=k.class_number OFFSET 0) c
 UNION ALL SELECT strm,class_number,campus,subject,catalog,NULL,NULL,NULL,false FROM ${schema}.active_evaluations
 WHERE strm BETWEEN $3 AND $4 AND ((strm,class_number) IN (SELECT strm,class_number FROM keys)) IS TRUE
 )
 SELECT c.subject||' '||c.catalog code,strm::text term,'catalog' kind,
 course_id,offering,career,bool_and(cancelled) cancelled,count(DISTINCT class_number)::int n,NULL::text disputed_key
 FROM wanted w CROSS JOIN heads a
 CROSS JOIN LATERAL (SELECT * FROM ${schema}.published_sections s
 WHERE s.term_code=a.term_code AND s.last_seen_run=a.run_id
 AND s.subject=w.subject AND s.catalog=w.catalog AND s.campus=$2 OFFSET 0) c
 GROUP BY c.subject,c.catalog,strm,course_id,offering,career
 UNION ALL SELECT e.subject||' '||e.catalog,strm::text,'evaluation',NULL,NULL,NULL,false,
 count(DISTINCT class_number)::int,NULL FROM wanted w JOIN ${schema}.active_evaluations e
 ON e.subject=w.subject AND e.catalog=w.catalog
 WHERE e.campus=$2 AND e.strm BETWEEN $3 AND $4
 GROUP BY e.subject,e.catalog,strm
 UNION ALL
 -- A disappearing snapshot or evaluation cannot clear an import-time dispute.
 -- Apply the same course, offering and career comparison as reuse.sql.
 SELECT k.subject||' '||k.catalog,k.strm::text,'conflict',NULL,NULL,NULL,false,0,
 k.strm::text||'/'||k.class_number
 FROM keys k LEFT JOIN live l USING(strm,class_number)
 GROUP BY k.strm,k.class_number,k.campus,k.subject,k.catalog,k.disputed
 HAVING k.disputed OR bool_or(l.class_number IS NOT NULL AND
   (l.campus,l.subject,l.catalog) IS DISTINCT FROM (k.campus,k.subject,k.catalog))
 OR count(DISTINCT (l.course_id,l.offering,l.career)) FILTER (WHERE l.in_catalog)>1`
  );
}
export function factsSql(schema: string, detail: boolean, card = false) {
  const previousGrades = card
    ? `,
 latest_release AS (
 SELECT subject,catalog,max(strm) strm FROM hits
 WHERE grade_doc IS NOT NULL AND original_strm IS NULL GROUP BY 1,2
 ), released AS (
 SELECT h.subject,h.catalog,h.strm,sum(h.grade_total)::int total,
 jsonb_agg(jsonb_build_array(d.labels,h.counts)) bins
 FROM hits h JOIN latest_release r USING(subject,catalog,strm)
 JOIN ${schema}.source d ON d.doc=h.grade_doc
 WHERE h.original_strm IS NULL GROUP BY 1,2,3
 )`
    : "";
  return (
    requested +
    `,
 hits AS MATERIALIZED (
 SELECT h.* FROM wanted w CROSS JOIN LATERAL (
 SELECT x.* FROM ${schema}.section x WHERE ${match}
 AND NOT x.disputed AND NOT ((x.strm::text||'/'||x.class_number)=ANY($7::text[]))
 AND (NOT $5::boolean OR x.original_strm IS NULL OR x.schedule_doc IS NOT NULL) OFFSET 0) h
 ), groups AS (
 SELECT campus,subject,catalog,strm,count(*)::int sections,count(schedule_doc)::int listed,
 count(*) FILTER(WHERE enrolled>0)::int pos,count(*) FILTER(WHERE enrolled=0)::int zeros,
 count(grade_doc) FILTER(WHERE NOT $5 OR original_strm IS NULL)::int graded,
 bool_or(original_strm IS NOT NULL AND NOT $5) inferred,
 array_agg(DISTINCT d.url) FILTER(WHERE d.url IS NOT NULL) grade,
 array_agg(DISTINCT s.url) FILTER(WHERE s.url IS NOT NULL) schedule
 ${
   detail
     ? `,CASE WHEN count(enrolled)=count(schedule_doc) THEN sum(enrolled)::int END scheduled,
 CASE WHEN count(h.capacity)=count(schedule_doc) THEN sum(h.capacity)::int END places,
 sum(grade_total) FILTER(WHERE NOT $5 OR original_strm IS NULL)::int total,
 max(original_strm) FILTER(WHERE NOT $5)::text original,
 array_agg(DISTINCT locator ORDER BY locator) FILTER(WHERE locator IS NOT NULL) locators,
 jsonb_agg(jsonb_build_array(d.labels,h.counts)) FILTER(WHERE d.url IS NOT NULL) bins`
     : ""
 }
 FROM hits h LEFT JOIN ${schema}.source d ON h.grade_doc=d.doc AND (NOT $5 OR h.original_strm IS NULL)
 LEFT JOIN ${schema}.source s ON h.schedule_doc=s.doc GROUP BY 1,2,3,4
 ), eari AS (
 SELECT e.*,d.url FROM wanted w CROSS JOIN LATERAL (
 SELECT x.* FROM ${schema}.enrollment x WHERE ${match} OFFSET 0) e
 JOIN ${schema}.source d ON e.doc=d.doc AND d.eari_check='equal'
 WHERE NOT $6::boolean OR right(d.url,4)::int <= $4
 ), combined AS (
 SELECT subject||' '||catalog code,strm::text term,campus,subject,catalog,strm,
 sections,listed,pos,zeros,graded,inferred,grade,schedule,e.url eari
 ${detail ? ",scheduled,places,total,original,locators,bins,enrolled_sections,enrollment,e.capacity,basis,row_no" : ""}
 FROM groups g FULL JOIN eari e USING(campus,subject,catalog,strm))${previousGrades}
 SELECT b.* ${card ? ",r.total,r.bins" : ""} ${detail ? ",t.title,t.url bulletin,t.locator title_locator,t.companion->>'url' campus_url,t.companion->>'locator' campus_locator" : ""}
 FROM combined b ${card ? "LEFT JOIN released r USING(subject,catalog,strm)" : ""} ${detail ? `LEFT JOIN ${schema}.title t USING(campus,subject,catalog,strm)` : ""}`
  );
}
