import pg from "pg";
import { writeFile } from "node:fs/promises";
import { LIBRARY_SEARCH_SQL } from "../../src/lib/rmp/library-queries.ts";

// Read-only database evidence for choosing indexes; no source payloads or credentials.
const output = process.argv[2] ?? "/tmp/osu-search-audit.json";
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 15000,
});
try {
  await client.connect();
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const version = (await client.query("SHOW server_version")).rows[0]
    .server_version;
  const extensions = (
    await client.query(
      "SELECT name,default_version,installed_version FROM pg_available_extensions WHERE name IN ('pg_trgm','unaccent','vector') ORDER BY name",
    )
  ).rows;
  const tables = (
    await client.query(
      "SELECT schemaname,relname,n_live_tup FROM pg_stat_user_tables WHERE schemaname IN ('osu_rmp','osu_eval','osu_catalog') ORDER BY n_live_tup DESC",
    )
  ).rows;
  const indexes = (
    await client.query(
      "SELECT schemaname,tablename,indexname,indexdef FROM pg_indexes WHERE schemaname IN ('osu_rmp','osu_eval','osu_catalog') ORDER BY schemaname,tablename,indexname",
    )
  ).rows;
  const plans = [];
  for (const [label, tokens] of [
    ["empty", []],
    ["name", ["smith"]],
    ["course", ["math1131"]],
  ]) {
    const plan = (
      await client.query(
        "EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) " + LIBRARY_SEARCH_SQL,
        ["ALL", "all", tokens, 24, 0],
      )
    ).rows[0]["QUERY PLAN"][0];
    plans.push({
      label,
      executionMs: plan["Execution Time"],
      planningMs: plan["Planning Time"],
      plan: plan.Plan,
    });
  }
  await client.query("COMMIT");
  const report = {
    generatedAt: new Date().toISOString(),
    version,
    extensions,
    tables,
    indexes,
    plans,
  };
  await writeFile(output, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        version,
        extensions,
        tables: tables.slice(0, 8),
        indexCount: indexes.length,
        plans: plans.map(({ label, executionMs, planningMs }) => ({
          label,
          executionMs,
          planningMs,
        })),
        output,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Search audit unavailable", error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await client.end();
}
