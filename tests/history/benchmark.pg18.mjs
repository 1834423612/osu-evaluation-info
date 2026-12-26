import { reviewCases, changeDuringRead } from "./benchmark-reviews.mjs";
import { loadSuite } from "./benchmark-load.mjs";
// Run only from the repository root with HISTORY_ZIP and a new output directory.
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { monitorEventLoopDelay } from "node:perf_hooks";
import {
  appendFileSync,
  writeFileSync,
  mkdirSync,
  realpathSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fixture, readers, machine, scenarios } from "./benchmark-fixture.mjs";
import { meter, planMetrics, summarize } from "./benchmark-metrics.mjs";

const { values: args } = parseArgs({
  options: {
    scale: { type: "string", default: "1" },
    synthetic: { type: "boolean" },
    output: { type: "string" },
    profile: { type: "string", default: "smoke" },
    versions: { type: "string", default: "work" },
  },
});
const profile = args.profile;
assert(["1", "3", "10"].includes(args.scale));
assert(
  ["screen", "core", "smoke", "load", "reviews", "scale", "restart"].includes(
    profile,
  ),
);
const versions = args.versions.split(",");
assert(
  versions.length &&
    versions.every((v) => ["work", "base", "parent"].includes(v)) &&
    new Set(versions).size === versions.length,
);
assert(args.output, "Choose a new private --output outside the checkout");
const out = resolve(args.output);
assert(
  relative(process.cwd(), realpathSync(resolve(out, ".."))).startsWith("../"),
);
mkdirSync(out, { mode: 0o700 });
const write = (file, value) =>
  writeFileSync(join(out, file + ".json"), JSON.stringify(value, null, 2));
const samples = [];
let seq = 0;
const hash = (x) => createHash("sha256").update(x).digest("hex");
const delay = monitorEventLoopDelay({ resolution: 5 });
const warm = profile === "restart" ? 0 : profile === "smoke" ? 1 : 5;
const trials =
  profile === "restart"
    ? 1
    : profile === "core"
      ? 100
      : ["screen", "reviews", "scale"].includes(profile)
        ? 30
        : 3;
const rounds = profile === "core" ? 3 : 1;
const expected = new Map();

async function observe(driver, db, domain, scenario, fields, trace) {
  const { query, controls, name } = scenario;
  const row = {
    id: ++seq,
    version: driver.id,
    scenario: name,
    ...fields,
    ok: false,
  };
  if (trace) row.capture = trace;
  const begin = performance.now();
  let payload;
  try {
    const res = await db.run(row, () => driver.read(domain, query));
    row.ms = performance.now() - begin;
    row.js =
      row.ms - row.queue - Object.values(row.parts).reduce((a, b) => a + b, 0);
    const start = performance.now();
    payload = JSON.stringify(res);
    row.json = performance.now() - start;
    row.bytes = Buffer.byteLength(payload);
    row.total = performance.now() - begin;
    row.hit = !Object.hasOwn(row.parts, "facts");
    // Compare the entire public result except the publication fingerprint,
    // which may change when the metadata contract is strengthened.
    assert.deepEqual(
      res.courses.map((r) => r.code),
      [...new Set(query.codes)],
    );
    assert.equal(res.campus, query.campus);
    if (controls?.size)
      for (const course of res.courses.filter((c) => controls.has(c.code))) {
        assert.ok(!course.gradeSummary);
        assert.ok(
          course.observations.every((o) =>
            o.sources.every(
              (s) => s.kind === "catalog" || s.kind === "evaluation",
            ),
          ),
        );
      }
    if (scenario.visible !== undefined) {
      const released = res.courses.filter((c) => c.gradeSummary);
      assert.equal(released.length, scenario.visible);
      assert.ok(released.every((c) => c.gradeSummary.reported === 16));
    }
    row.digest = hash(JSON.stringify(res.courses));
    if (expected.has(name))
      assert.equal(row.digest, expected.get(name), "A/B or cold/warm mismatch");
    else expected.set(name, row.digest);
    assert.equal(row.returned, 1);
    assert.ok(
      "head" in row.parts && "stock" in row.parts && "commit" in row.parts,
    );
    if (query.publication) assert.ok("latest" in row.parts);
    if (fields.mode === "cold") assert.equal(row.hit, false, "Missing facts");
    if (fields.mode === "overflow")
      assert.equal(row.hit, false, "Oversized projection cached");
    if (fields.mode === "hot") assert.equal(row.hit, true, "Unexpected miss");
    if (driver.id !== "parent")
      assert.ok(
        row.calls <= (row.hit ? 4 : 5) + Number(!!query.publication),
        "SQL budget",
      );
    assert.equal(row.degraded, 0, "review fallback");
    row.ok = true;
  } catch (error) {
    row.error = error.code ?? "other";
    if (
      row.error === "ERR_ASSERTION" ||
      error.message === "Unclassified history SQL"
    )
      console.error("check failed", row.id, error.message.slice(0, 90));
    row.total ??= performance.now() - begin;
  }
  delete row.capture;
  const mem = process.memoryUsage();
  row.rss = mem.rss;
  row.heap = mem.heapUsed;
  row.loop = delay.max / 1e6;
  return { row, payload };
}

function record(row) {
  samples.push(row);
  appendFileSync(join(out, "samples.jsonl"), JSON.stringify(row) + "\n");
}

function report() {
  const groups = Object.groupBy(
    samples.filter((s) => !s.warmup),
    (r) => [r.scenario, r.version, r.mode, r.round].join("/"),
  );
  const summary = Object.fromEntries(
    Object.entries(groups).map(([k, rows]) => [k, summarize(rows)]),
  );
  write("summary", summary);
  if (profile === "load") {
    const groups = Object.groupBy(
      samples.filter((s) => !s.warmup && s.mode.startsWith("http")),
      (r) => [r.mode, r.version].join("/"),
    );
    write(
      "transport",
      Object.fromEntries(
        Object.entries(groups).map(([k, rows]) => [k, summarize(rows)]),
      ),
    );
  }
  const failures = samples.filter((s) => !s.ok);
  console.log({ n: samples.length, failures: failures.length });
  if (failures.length) process.exitCode = 1;
}

async function plans(pool, db, driver, scenario) {
  const capture = [];
  const { row } = await observe(
    driver,
    db,
    db.domain(),
    scenario,
    { mode: "plan" },
    capture,
  );
  const tag = scenario.name + "-" + driver.id;
  const sql = capture.map(({ stage, sql, values }) => ({
    stage,
    sql,
    types: values?.map((v) => (Array.isArray(v) ? "array" : typeof v)),
  }));
  write(tag + "-templates", sql);
  const c = await pool.connect();
  try {
    // Bind the same parameters on a separate request. Never persist the
    // parameters. Plans contain synthetic values and public catalog codes only.
    await c.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='3500ms'; SET LOCAL lock_timeout='500ms'",
    );
    const summary = [];
    for (const [i, call] of capture.entries()) {
      const { stage, values } = call;
      let text = call.sql.trim();
      if (stage === "head" && text.startsWith("BEGIN")) {
        if (!text.includes(".publication")) continue;
        text = text.split(";").at(-1).trim();
      }
      if (/^(?:COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/.test(text)) continue;
      assert.ok(/^(?:WITH|SELECT)\b/i.test(text));
      const data = (
        await c.query(
          "EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON, TIMING OFF) " +
            text,
          values,
        )
      ).rows[0]["QUERY PLAN"][0];
      write(tag + "-" + stage + i, data);
      summary.push({ stage, ...planMetrics(data) });
    }
    write(tag + "-plans", summary);
    assert(row.ok, "plan capture request failed");
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
}

await fixture(async (temp, pool, restart) => {
  const builds = await readers(temp, versions);
  const db = meter(pool);
  const metadata = await machine(pool);
  write("environment", { ...metadata, args, warm, trials, rounds, builds });
  const cases =
    profile === "reviews"
      ? await reviewCases(pool)
      : await scenarios(pool, profile);
  delay.enable();
  try {
    if (profile === "restart") {
      // PG shared buffers are cold. Do not flush the host's file cache.
      for (const driver of builds) {
        const server = await restart();
        const cold = meter(server);
        const scenario = cases.find((c) => c.name === "COL-card200");
        const { row } = await observe(driver, cold, cold.domain(), scenario, {
          mode: "cold",
          round: 1,
          warmup: false,
        });
        record(row);
        assert.equal(server.idleCount, server.totalCount);
      }
      return;
    }
    if (profile === "load") {
      await loadSuite({ cases, builds, db, record, observe, delay, warm });
      assert.equal(pool.idleCount, pool.totalCount);
      return;
    }
    for (const scenario of cases) {
      await scenario.setup?.();
      for (let round = 1; round <= rounds; round++) {
        const offset = samples.length;
        delay.reset();
        for (let i = -warm; i < trials; i++) {
          const order = (i + round) % 2 === 0 ? builds : builds.toReversed();
          for (const driver of order) {
            const shared = db.domain();
            let overflow = false;
            for (const mode of ["cold", "hot"]) {
              const { row } = await observe(driver, db, shared, scenario, {
                mode: overflow ? "overflow" : mode,
                round,
                warmup: i < 0,
              });
              overflow = row.projected > 24000;
              record(row);
            }
          }
        }
        const rows = samples.slice(offset).filter((r) => !r.warmup);
        console.log(
          scenario.name,
          round,
          Object.fromEntries(
            Object.entries(
              Object.groupBy(rows, (r) => r.version + "/" + r.mode),
            ).map(([k, v]) => {
              const s = summarize(v);
              return [k, [s.reader.p95, s.failures]];
            }),
          ),
        );
      }
    }
    for (const scenario of cases) {
      if (profile === "screen" && !scenario.name.startsWith("COL-")) continue;
      await scenario.setup?.();
      for (const driver of builds) await plans(pool, db, driver, scenario);
    }
    if (profile === "reviews")
      await changeDuringRead(pool, builds, db, observe, record, cases.at(-1));
    assert.equal(pool.idleCount, pool.totalCount);
  } finally {
    delay.disable();
    report();
  }
}, args);
