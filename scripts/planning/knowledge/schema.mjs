import { readFile } from "node:fs/promises";
import { planningSchema } from "../../../src/lib/planning/namespace.ts";

export async function knowledgeSchemaSql() {
  const schema = planningSchema();
  if (schema !== "osu_planning_dev")
    throw Error("Knowledge writes require the isolated dev schema");
  return (
    await readFile(
      new URL("../../../db/schemas/planning-knowledge.sql", import.meta.url),
      "utf8",
    )
  ).replaceAll("osu_planning", '"' + schema + '"');
}

export function guard() {
  if (
    planningSchema() !== "osu_planning_dev" ||
    process.env.NODE_ENV === "production"
  )
    throw Error("Isolated development storage required");
}

// Use the same checked-out client for every statement. PGlite serializes callback transactions.
export async function transaction(db, fn) {
  guard();
  if (db.transaction) return db.transaction(fn);
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL lock_timeout='3s'");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
