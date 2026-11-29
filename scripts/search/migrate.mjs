import pg from "pg";
import { readFile } from "node:fs/promises";

// CONCURRENTLY keeps source collection and reads available during index builds.
// Run only AFTER deploying the set-based library query:
// node --env-file-if-exists=.env.local scripts/search/migrate.mjs --after-query-release
if (!process.argv.includes("--after-query-release")) {
  console.error(
    "Deploy the set-based RMP search query first. Then rerun with --after-query-release. Review GIN indexes can slow the previous correlated query.",
  );
  process.exit(1);
}
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 180000,
});
try {
  const sql = await readFile(
    new URL("../../db/schemas/search-indexes.sql", import.meta.url),
    "utf8",
  );
  await client.connect();
  const target = (
    await client.query(
      "SELECT current_database() database,to_regclass('osu_rmp.professor')::text profiles,to_regclass('osu_rmp.review')::text reviews",
    )
  ).rows[0];
  if (!target.profiles || !target.reviews)
    throw new Error("RMP search source schema is missing");
  console.log(JSON.stringify({ target }));
  await client.query("SET lock_timeout='3s'");
  for (const statement of sql
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)) {
    await client.query(statement);
  }
  const { rows } = await client.query(
    "SELECT indexrelid::regclass::text name,indisvalid valid FROM pg_index WHERE indexrelid::regclass::text LIKE 'osu_rmp.rmp_%_idx' ORDER BY name",
  );
  if (rows.some((row) => !row.valid))
    throw new Error("Invalid concurrent index; inspect before retrying");
  console.log(JSON.stringify({ indexes: rows }, null, 2));
} catch (error) {
  console.error("Search index migration failed", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
