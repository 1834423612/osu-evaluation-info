import { readSSLECatalog } from "@/lib/calendar/ssle-catalog";
import { getDatabasePool } from "@/lib/db";
import { planningTable } from "@/lib/planning/namespace";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const term = params.get("term");
  const snapshot = params.get("snapshot");
  if (
    (term && !/^(Autumn|Spring|Summer) 20\d{2}$/.test(term)) ||
    (snapshot && !/^[a-f0-9]{64}$/.test(snapshot))
  ) {
    return Response.json(
      { error: "Invalid roster selection" },
      { status: 400 },
    );
  }
  try {
    const db = getDatabasePool();
    const heads = planningTable("ssle_roster_current");
    const rows = planningTable("ssle_roster_row");
    // Search cards only need course identities and activation dates.
    if (snapshot && params.get("view") === "catalog") {
      return Response.json(await readSSLECatalog(snapshot), {
        headers: { "Cache-Control": "public, max-age=300" },
      });
    }
    const result = term
      ? await db.query(
          `SELECT DISTINCT r.campus, r.subject, r.catalog_number AS "catalogNumber",
       r.activation_date::text AS "activationDate" FROM ${heads} h
       JOIN ${rows} r ON r.snapshot_id=h.snapshot_id WHERE h.term=$1`,
          [term],
        )
      : snapshot
        ? await db.query(
            `SELECT ordinal, campus, subject, catalog_number AS "catalogNumber", component,
       class_number AS "classNumber", first_name AS "firstName", last_name AS "lastName",
       activation_date::text AS "activationDate", comments FROM ${rows} WHERE snapshot_id=$1
       ORDER BY campus, subject, catalog_number, class_number, last_name, first_name, ordinal`,
            [snapshot],
          )
        : await db.query(
            `SELECT s.id, s.term, s.accurate_as_of::text AS "accurateAsOf" FROM ${heads} h
       JOIN ${planningTable("ssle_roster_snapshot")} s ON h.snapshot_id=s.id ORDER BY s.accurate_as_of DESC`,
          );
    return Response.json(result.rows, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch {
    return Response.json({ error: "SSLE roster unavailable" }, { status: 503 });
  }
}
