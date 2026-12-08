import { getDatabasePool } from "@/lib/db";
import { planningTable } from "@/lib/planning/namespace";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const ssleOnly = new URL(request.url).searchParams.get("scope") === "ssle";
    const result = await getDatabasePool().query(
      `SELECT data, max(fetched_at) OVER () AS last_change FROM ${planningTable("academic_calendar")} ${ssleOnly ? "WHERE data ? 'ssle'" : ""} ORDER BY data->>'date',id`,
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
