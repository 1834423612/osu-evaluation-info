import { readFile } from "node:fs/promises";
import { planningSchema } from "../../src/lib/planning/namespace.ts";

export async function ssleRosterSchemaSql(schema) {
  const sql = await readFile(
    new URL("../../db/schemas/planning-ssle-roster.sql", import.meta.url),
    "utf8",
  );
  return sql.replaceAll(
    "osu_planning",
    '"' + planningSchema({ PLANNING_SCHEMA: schema }) + '"',
  );
}
