import { getDatabasePool } from "@/lib/db";
import { planningTable } from "@/lib/planning/namespace";
import { acceptedCatalogRunSql } from "@/lib/catalog/snapshot-policy";
import type { SSLECatalogCourse } from "@/lib/calendar/ssle-lifecycle";

/** Only published, same-campus catalog records can corroborate a roster section. */
export async function readSSLECatalog(snapshotId: string) {
  const db = getDatabasePool();
  const {
    rows: [head],
  } = await db.query<{ term: string; run_id: string }>(
    `
    SELECT a.term_code AS term,a.run_id FROM ${planningTable("ssle_roster_snapshot")} s
    JOIN osu_catalog.term_archives a ON a.term_code=('1' || right(s.term,2) || CASE split_part(s.term,' ',1)
      WHEN 'Spring' THEN '2' WHEN 'Summer' THEN '4' ELSE '8' END)
    WHERE s.id=$1 AND ${acceptedCatalogRunSql("a.run_id")}`,
    [snapshotId],
  );
  if (!head) return [];
  // Aggregate the accepted term once per table. Joining the archive views directly
  // can rescan every section for each of several thousand participating courses.
  const [courses, sections] = await Promise.all([
    db.query<Omit<SSLECatalogCourse, "sections">>(
      `
      WITH requested AS (SELECT DISTINCT campus,subject,catalog_number FROM ${planningTable("ssle_roster_row")} WHERE snapshot_id=$1)
      SELECT concat_ws('-',$3::text,r.subject,r.catalog_number,r.campus) AS id, $3::text AS "termCode",
        r.subject, r.catalog_number AS "catalogNumber", r.campus AS "campusCode",
        coalesce(min(c.data->>'campus'),r.campus) AS campus, min(c.title) AS title
      FROM requested r JOIN osu_catalog.course_snapshots c ON c.last_seen_run=$2::uuid AND c.term_code=$3
        AND c.subject=r.subject AND c.catalog_number=r.catalog_number AND c.campus_code=r.campus
      GROUP BY r.campus,r.subject,r.catalog_number HAVING count(DISTINCT c.title)=1`,
      [snapshotId, head.run_id, head.term],
    ),
    db.query<{ id: string; sections: SSLECatalogCourse["sections"] }>(
      `
      SELECT concat_ws('-',term_code,subject,catalog_number,campus_code) AS id,
        json_agg(json_build_object('id',concat_ws('-',term_code,class_number),'classNumber',class_number,
          'section',coalesce(data->>'section',''),'session',coalesce(data->>'sessionDescription',''),
          'component',coalesce(data->>'component',''),'sessionCode',coalesce(data->>'sessionCode',''))) AS sections
      FROM osu_catalog.section_snapshots WHERE last_seen_run=$1::uuid AND term_code=$2
      GROUP BY term_code,subject,catalog_number,campus_code`,
      [head.run_id, head.term],
    ),
  ]);
  const byId = new Map(sections.rows.map((row) => [row.id, row.sections]));
  return courses.rows.map((course) => ({
    ...course,
    sections: byId.get(course.id) ?? [],
  }));
}
