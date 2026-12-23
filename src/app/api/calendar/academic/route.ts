import { getDatabasePool } from "@/lib/db";
import { planningTable } from "@/lib/planning/namespace";
export const runtime = "nodejs";
// Never include collector configuration, raw rows or individual identities.
async function readRelease() {
  try {
    const { rows } = await getDatabasePool().query(`
      SELECT expected_date::text AS "expectedDate",
             first_detected_at AS "firstDetectedAt", synced_at AS "syncedAt",
             course_count AS "courseCount", row_count AS "rowCount"
      FROM osu_eval.ssle_release WHERE term_label = 'AU 26'
    `);
    return rows[0] ?? null;
  } catch (error) {
    // Calendar reads must still work before the collector installs its table.
    if ((error as { code?: string }).code === "42P01") return null;
    throw error;
  }
}

export async function GET(request: Request) {
  try {
    const ssleOnly = new URL(request.url).searchParams.get("scope") === "ssle";
    const result = await getDatabasePool().query(
      `SELECT data, max(fetched_at) OVER () AS last_change FROM ${planningTable("academic_calendar")} ${ssleOnly ? "WHERE data ? 'ssle'" : ""} ORDER BY data->>'date',id`,
    );
    return Response.json(
      {
        ...(ssleOnly && { au26Release: await readRelease() }),
        days: result.rows.map((row) => row.data),
        fetchedAt: result.rows[0]?.last_change ?? null,
      },
      {
        headers: {
          "Cache-Control": ssleOnly
            ? "public, max-age=60, s-maxage=60"
            : "public, max-age=300, s-maxage=3600",
        },
      },
    );
  } catch {
    return Response.json(
      { days: [], error: "Academic calendar unavailable" },
      { status: 503 },
    );
  }
}
