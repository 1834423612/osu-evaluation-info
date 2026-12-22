import { readFile } from "node:fs/promises";
import { planningSchema } from "../../src/lib/planning/namespace.ts";

export async function pathwaySchemaSql() {
  const sql = await readFile(
    new URL("../../db/schemas/planning-pathways.sql", import.meta.url),
    "utf8",
  );
  return sql.replaceAll("osu_planning", '"' + planningSchema() + '"');
}
