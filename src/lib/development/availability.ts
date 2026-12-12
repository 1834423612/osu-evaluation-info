import { queryDatabase } from "../db.ts";
import {
  normalizeSectionAvailability,
  validAvailabilityQuery,
} from "../catalog/section-availability.ts";
import { isDevSandbox } from "./sandbox.ts";

/** Match the complete availability identity against the current teaching roster. */
export async function sandboxAvailability(params: URLSearchParams) {
  if (!isDevSandbox()) return new Response(null, { status: 404 });
  const query = {
    courseId: params.get("courseId") ?? "",
    courseOfferingNumber: params.get("courseOfferingNumber") ?? "",
    classSection: params.get("classSection") ?? "",
    sessionCode: params.get("sessionCode") ?? "",
    termCode: params.get("termCode") ?? "",
  };
  const headers = { "Cache-Control": "no-store" };
  if (!validAvailabilityQuery(query))
    return Response.json(
      { error: "Invalid availability identifiers" },
      { status: 400, headers },
    );
  const { rows } = await queryDatabase<{ payload: Record<string, unknown> }>(
    `
    SELECT a.payload
    FROM osu_catalog.term_archives h JOIN osu_catalog.section_snapshots s
      ON h.term_code=s.term_code AND h.run_id=s.last_seen_run
    JOIN osu_catalog.dev_availability a
      ON s.term_code=a.term_code AND s.class_number=a.class_number
    WHERE s.term_code=$1 AND s.course_id=$2 AND s.offering_number=$3
      AND s.data->>'section'=$4 AND s.data->>'sessionCode'=$5
  `,
    [
      query.termCode,
      query.courseId,
      query.courseOfferingNumber,
      query.classSection,
      query.sessionCode,
    ],
  );
  const availability =
    rows.length === 1
      ? normalizeSectionAvailability({
          status: "success",
          data: { availability: rows[0].payload },
        })
      : null;
  return Response.json({ availability }, { headers });
}
