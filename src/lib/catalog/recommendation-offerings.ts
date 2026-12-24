export function resolveDiscoveryCampus(
  campuses: { code: string }[],
  selectedCampus: string,
) {
  // Snapshot counts can vary by term. A chosen location must never fall back.
  const campus =
    selectedCampus ||
    campuses.find((entry) => entry.code === "COL")?.code ||
    campuses[0]?.code;
  return campuses.some((entry) => entry.code === campus) ? campus : undefined;
}

// Sections and instructors are grouped by code. Do not inherit the first
// offering's career when another is missing it or disagrees.
export const offeringSQL = `
 WITH courses AS (
 SELECT DISTINCT ON(subject,catalog_number) subject,catalog_number,data,
 min(coalesce(data->>'academicCareer','')) OVER by_code = max(coalesce(data->>'academicCareer','')) OVER by_code AS unanimous
 FROM osu_catalog.course_snapshots
 WHERE last_seen_run=$1::uuid AND term_code=$2 AND campus_code=$3
 WINDOW by_code AS (PARTITION BY subject,catalog_number ORDER BY course_id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
 ORDER BY subject,catalog_number,course_id
 ), roster AS (
 SELECT subject,catalog_number,class_number,data FROM osu_catalog.section_snapshots
 WHERE last_seen_run=$1::uuid AND term_code=$2 AND campus_code=$3
 ), classes AS (
 SELECT subject,catalog_number,array_agg(DISTINCT class_number::text ORDER BY class_number::text) classes FROM roster GROUP BY subject,catalog_number
 ), staff AS (
 SELECT subject,catalog_number,json_agg(json_build_object('name',name,'email',email,'section',section) ORDER BY email) staff
 FROM (SELECT subject,catalog_number,person->>'email' email,min(person->>'displayName') AS name,min(class_number::text) AS section
 FROM roster, LATERAL jsonb_array_elements(data->'meetings') meeting,LATERAL jsonb_array_elements(meeting->'instructors') person
 WHERE person->>'email' IS NOT NULL AND person->>'displayName' IS NOT NULL GROUP BY subject,catalog_number,person->>'email') people
 GROUP BY subject,catalog_number
 )
 SELECT CASE WHEN courses.unanimous THEN courses.data ELSE courses.data - 'academicCareer' END AS data,classes.classes,staff.staff FROM courses JOIN classes USING(subject,catalog_number)
 LEFT JOIN staff USING(subject,catalog_number) ORDER BY subject,catalog_number`;
