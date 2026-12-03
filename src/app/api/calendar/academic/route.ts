import { getDatabasePool } from "@/lib/db";
import { planningTable } from "@/lib/planning/namespace";
export const runtime = "nodejs";
export async function GET() {
  try {
    const result = await getDatabasePool().query(
      `SELECT data, max(fetched_at) OVER () AS last_change FROM ${planningTable("academic_calendar")} ORDER BY data->>'date'`,
    );
    return Response.json(
      {
        days: result.rows.map((row) => row.data),
        fetchedAt: result.rows[0]?.last_change ?? null,
      },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } },
    );
  } catch {
    return Response.json(
      { days: [], error: "Academic calendar unavailable" },
      { status: 503 },
    );
  }
}
