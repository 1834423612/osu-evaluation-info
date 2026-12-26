import { readFileSync } from "node:fs";
import { domainSchema } from "../../src/lib/user-data/namespace.ts";
export async function seed(db) {
  const schema = domainSchema("history_section");
  if (schema !== "osu_history_dev")
    throw Error("Expected an isolated history domain");
  for (const name of ["history", "history-stock"]) {
    await db.query(
      readFileSync("db/schemas/" + name + ".sql", "utf8").replaceAll(
        "__HISTORY__",
        schema,
      ),
    );
  }
}
