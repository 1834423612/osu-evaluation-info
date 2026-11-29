import pg from "pg";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { LIBRARY_SEARCH_SQL } from "../../src/lib/rmp/library-queries.ts";

// Optional baseline module exports LIBRARY_SEARCH_SQL. Both versions use the
// same database, indexes and warm cache; order alternates to reduce order bias.
const baselinePath = process.argv[2];
const baseline = baselinePath
  ? (await import(pathToFileURL(baselinePath).href)).LIBRARY_SEARCH_SQL
  : null;
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 20000,
});
const samples = [];
try {
  await client.connect();
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  for (let round = 0; round < 4; round++) {
    for (const [label, tokens] of [
      ["empty", []],
      ["name", ["smith"]],
      ["course", ["math1131"]],
    ]) {
      const variants = baseline
        ? [
            ["before", baseline],
            ["after", LIBRARY_SEARCH_SQL],
          ]
        : [["after", LIBRARY_SEARCH_SQL]];
      if (round % 2) variants.reverse();
      for (const [variant, sql] of variants) {
        const started = performance.now();
        const result = await client.query(sql, ["ALL", "all", tokens, 24, 0]);
        samples.push({
          round,
          variant,
          label,
          ms: performance.now() - started,
          total: result.rows[0]?.total ?? 0,
          ids: result.rows.map((row) => row.id).sort(),
        });
      }
    }
  }
  await client.query("COMMIT");
  const summary = [];
  for (const label of ["empty", "name", "course"])
    for (const variant of baseline ? ["before", "after"] : ["after"]) {
      const group = samples.filter(
        (item) =>
          item.label === label && item.variant === variant && item.round > 0,
      );
      const timings = group.map((item) => item.ms).sort((a, b) => a - b);
      summary.push({
        label,
        variant,
        warmRuns: timings.length,
        medianMs: Math.round(timings[Math.floor(timings.length / 2)]),
        minMs: Math.round(timings[0]),
        maxMs: Math.round(timings.at(-1)),
        total: group[0].total,
      });
    }
  const output = process.argv[3] ?? "/tmp/osu-search-comparison.json";
  await writeFile(
    output,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), summary, samples },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ summary, output }, null, 2));
} catch (error) {
  console.error("Search comparison failed", error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await client.end();
}
