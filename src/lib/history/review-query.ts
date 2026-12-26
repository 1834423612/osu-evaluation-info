/** One row per held historical section. Match public claims by term and class
 * across campuses, never by the (potentially conflicting) printed code. */
export function reviewSql(
  schema: string,
  targeted: boolean | "released",
): string {
  if (!/^[a-z][a-z0-9_]*$/.test(schema)) throw Error("invalid_history_schema");
  const selected = targeted
    ? `SELECT h.strm,h.class_number,h.campus,h.subject,h.catalog,h.disputed
       FROM (SELECT DISTINCT split_part(key,'/',1)::int strm,split_part(key,'/',2) class_number
             FROM ${targeted === "released" ? "released" : "unnest($1::text[]) key"} WHERE key ~ '^1[0-9]{2}[248]/[0-9]+$') w
       CROSS JOIN LATERAL (SELECT * FROM ${schema}.section s
          WHERE s.strm=w.strm AND s.class_number=w.class_number OFFSET 0) h`
    : `SELECT strm,class_number,campus,subject,catalog,disputed FROM ${schema}.section`;
  // Let full scans use the indexed section table directly. Only materialize
  // requested keys, and expand evaluation claims after isolating the holds.
  return `WITH keys AS ${targeted ? "" : "NOT "}MATERIALIZED (${selected}),
  heads AS MATERIALIZED (
    SELECT term_code,run_id FROM ${schema}.catalog_heads
    WHERE term_code IN (SELECT DISTINCT strm::text FROM keys)
  ), catalog AS MATERIALIZED (
    SELECT c.strm,c.class_number,c.campus,c.subject,c.catalog,c.course_id,c.offering,c.career,c.cancelled
    FROM keys k JOIN heads a ON a.term_code=k.strm::text
    CROSS JOIN LATERAL (SELECT * FROM ${schema}.published_sections s
      WHERE s.term_code=a.term_code AND s.last_seen_run=a.run_id
        AND s.class_number=k.class_number OFFSET 0) c
  ), held AS MATERIALIZED (
    SELECT strm,class_number FROM keys WHERE disputed
    UNION
    SELECT k.strm,k.class_number FROM keys k
      ${
        targeted
          ? `CROSS JOIN LATERAL (
        SELECT strm,class_number,campus,subject,catalog FROM ${schema}.active_evaluations ev
        WHERE ev.strm=k.strm AND ev.class_number=k.class_number OFFSET 0
      ) e`
          : `JOIN ${schema}.active_evaluations e USING(strm,class_number)`
      }
      WHERE NOT k.disputed AND (k.campus,k.subject,k.catalog) IS DISTINCT FROM (e.campus,e.subject,e.catalog)
    UNION
    SELECT k.strm,k.class_number FROM keys k JOIN catalog l USING(strm,class_number)
      WHERE (k.campus,k.subject,k.catalog) IS DISTINCT FROM (l.campus,l.subject,l.catalog)
    UNION
    SELECT strm,class_number FROM catalog GROUP BY 1,2
      HAVING count(DISTINCT (course_id,offering,career))>1
  ), live AS (
    SELECT 'catalog'::text kind,c.* FROM catalog c
    UNION ALL
    SELECT 'evaluation',e.strm,e.class_number,e.campus,e.subject,e.catalog,NULL,NULL,NULL,false
    FROM held k CROSS JOIN LATERAL (SELECT strm,class_number,campus,subject,catalog
      FROM ${schema}.active_evaluations e
      WHERE e.strm=k.strm AND e.class_number=k.class_number OFFSET 0) e
  ), claims AS (
    SELECT l.strm,l.class_number,jsonb_agg(DISTINCT item ORDER BY item) claims
    FROM held JOIN live l USING(strm,class_number)
    CROSS JOIN LATERAL (SELECT to_jsonb(l)-'strm'-'class_number' item) j
    GROUP BY 1,2
  )
  SELECT h.strm::text||'/'||h.class_number key,h.campus,h.subject,h.catalog,h.strm::text term,
    h.class_number::text,h.disputed,h.original_strm IS NOT NULL inferred,
    g.url grade_url,s.url schedule_url,g.sha256 grade_sha,s.sha256 schedule_sha,
    encode(sha256(convert_to(jsonb_build_array(to_jsonb(h),to_jsonb(g),to_jsonb(s))::text,'UTF8')),'hex') stamp,
    coalesce(c.claims,'[]'::jsonb) claims,
    h.catalog ~ '^[0-9]+[.][0-9]+$' AND EXISTS (
      SELECT FROM (
        SELECT x.catalog FROM ${schema}.section x
          WHERE x.campus=h.campus AND x.subject=h.subject AND x.strm=h.strm
        UNION ALL
        SELECT x.catalog FROM ${schema}.enrollment x
          WHERE x.campus=h.campus AND x.subject=h.subject AND x.strm=h.strm
        UNION ALL
        SELECT y.catalog_number FROM heads a JOIN osu_catalog.course_snapshots y
          ON y.term_code=a.term_code AND y.last_seen_run=a.run_id
          WHERE a.term_code=h.strm::text AND y.campus_code=h.campus AND y.subject=h.subject
        UNION ALL
        SELECT x.catalog FROM heads a CROSS JOIN LATERAL (
          SELECT catalog FROM ${schema}.published_sections y
          WHERE y.term_code=a.term_code AND y.last_seen_run=a.run_id
            AND y.campus=h.campus AND y.subject=h.subject OFFSET 0
        ) x WHERE a.term_code=h.strm::text
      ) other WHERE other.catalog <> h.catalog AND other.catalog ~ '^[0-9]+[.][0-9]+$'
        AND rtrim(other.catalog,'0')=rtrim(h.catalog,'0')
    ) collision
  FROM held JOIN ${schema}.section h USING(strm,class_number)
  LEFT JOIN ${schema}.source g ON g.doc=h.grade_doc
  LEFT JOIN ${schema}.source s ON s.doc=h.schedule_doc
  LEFT JOIN claims c USING(strm,class_number)
  ORDER BY h.strm DESC,h.campus,h.subject,h.catalog,h.class_number`;
}
