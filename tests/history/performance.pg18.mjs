import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import pg from "pg";
import {
  startSandbox,
  launcherReference,
} from "../../scripts/dev-db/start.mjs";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { readOfferingHistory } from "../../src/lib/history/reader.ts";
import { referenceCampuses } from "../../src/lib/planning/reference-model.ts";

const sandbox = process.argv.includes("--local")
  ? await startSandbox({ referenceDump: launcherReference() })
  : null;
const env = sandbox?.env ?? process.env;
validateSandbox(env);
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 6 });
let sql = 0;
pool.on("connect", (c) => {
  const query = c.query.bind(c);
  c.query = (...a) => {
    sql++;
    return query(...a);
  };
});
function stats(samples) {
  const ms = samples.map((r) => r.ms).sort((a, b) => a - b);
  return {
    n: ms.length,
    p50: ms[Math.ceil(0.5 * ms.length) - 1],
    p95: ms[Math.ceil(0.95 * ms.length) - 1],
    sql: [...new Set(samples.map((r) => r.sql))],
    bytes: samples[0].bytes,
  };
}
async function time(query) {
  const start = performance.now(),
    before = sql;
  const res = await readOfferingHistory(pool, query);
  const bytes = Buffer.byteLength(JSON.stringify(res));
  assert.equal(res.courses.length, query.codes.length);
  if (query.latestBefore) {
    assert.ok(
      res.courses.some((c) => c.gradeSeries),
      "a series must be returned for high-coverage courses",
    );
    for (const course of res.courses) {
      assert.ok(course.observations.length <= 1);
      if (!course.gradeSeries) continue;
      assert.ok(course.gradeSeries.length >= 2);
      assert.deepEqual(course.gradeSeries[0], course.gradeSummary);
      let before = query.latestBefore;
      for (const release of course.gradeSeries) {
        assert.ok(release.term < before);
        before = release.term;
        assert.equal(
          release.reported,
          Object.values(release.bands).reduce((n, v) => n + (v ?? 0), 0) +
            (release.other ?? 0) +
            (release.withdrawals ?? 0),
        );
      }
    }
  }
  return { ms: performance.now() - start, sql: sql - before, bytes };
}
try {
  const count = (
    await pool.query("select count(*) from osu_history_dev.section")
  ).rows[0].count;
  assert.ok(Number(count) >= 110208, "Import v2 before benchmarking");
  for (const campus of referenceCampuses) {
    // WST has fewer than 200 distinct v2 codes. Include out-of-campus
    // controls at the end and require them to contribute no package sources.
    const sampleRows = (
      await pool.query(
        `SELECT subject||' '||catalog code,count(*) FILTER(WHERE campus=$1)::int local_count FROM osu_history_dev.section GROUP BY subject,catalog ORDER BY local_count DESC,1 LIMIT 200`,
        [campus],
      )
    ).rows;
    const samples = sampleRows.map((x) => x.code);
    const cards = { campus, codes: samples, latestBefore: "1272" };
    const firstBatch = await time(cards);
    const cachedBatch = await time(cards);
    assert.ok(firstBatch.sql <= 5 && cachedBatch.sql <= 4);
    console.log(
      JSON.stringify({
        campus,
        cards: samples.length,
        firstBatch,
        cachedBatch,
      }),
    );
    const controls = sampleRows
      .filter((r) => !r.local_count)
      .map((r) => r.code);
    if (controls.length) {
      const result = await readOfferingHistory(pool, {
        campus,
        codes: controls,
      });
      assert.ok(
        result.courses.every((c) =>
          c.observations.every((o) =>
            o.sources.every(
              (s) => s.kind === "catalog" || s.kind === "evaluation",
            ),
          ),
        ),
      );
    }
    for (const n of [1, 10, 50, 200]) {
      const codes =
        n === 1 && campus !== "WST" ? ["ACCTMIS 2200"] : samples.slice(0, n);
      assert.equal(codes.length, n);
      const cold = [],
        warm = [];
      for (let i = 0; i < 12; i++) {
        // Equivalent query bounds but different keys, then an identical request.
        const q = {
          campus,
          codes,
          detail: n === 1,
          from: String(1002 + i * 10),
        };
        cold.push(await time(q));
        warm.push(await time(q));
      }
      assert.ok(cold.every((r) => r.sql <= 5) && warm.every((r) => r.sql <= 4));
      console.log(
        JSON.stringify({
          campus,
          n,
          controls: codes.filter((x) => controls.includes(x)).length,
          cold: stats(cold),
          warm: stats(warm),
        }),
      );
    }
  }
  const started = performance.now();
  const samples = await Promise.all(
    Array.from({ length: 24 }, (_, i) =>
      time({
        campus: referenceCampuses[i % 6],
        codes: ["ACCTMIS 2200"],
        detail: true,
      }),
    ),
  );
  console.log(
    JSON.stringify({
      concurrent: 24,
      ms: performance.now() - started,
      p95: stats(samples).p95,
    }),
  );
} finally {
  await pool.end();
  await sandbox?.stop();
}
