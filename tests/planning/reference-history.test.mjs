import { test } from "node:test";
import assert from "node:assert/strict";
import { referenceReader } from "../../src/lib/planning/reference-database.ts";
import { historyPageLimit } from "../../src/lib/planning/reference-model.ts";

function model() {
  const stats = { reads: 0, open: 0, rollbacks: 0, vector: "old", fail: false };
  const head = {
    run_id: "head",
    terms: ["1268", "1272"],
    complete: true,
    published_at: new Date("2026-12-01"),
  };
  const pool = {
    async connect() {
      let transaction = false;
      stats.open++;
      return {
        release() {
          assert.equal(transaction, false);
          stats.open--;
        },
        async query(sql, args) {
          if (sql === "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY") {
            transaction = true;
            return {};
          }
          assert.ok(transaction);
          if (sql === "COMMIT" || sql === "ROLLBACK") {
            if (sql === "ROLLBACK") stats.rollbacks++;
            transaction = false;
            return {};
          }
          if (sql.includes("history-vector")) {
            const terms = args.find(Array.isArray);
            assert.deepEqual(terms, [
              "1244",
              "1248",
              "1252",
              "1254",
              "1258",
              "1262",
              "1264",
              "1268",
              "1272",
            ]);
            return {
              rows: terms.map((term) => ({
                term,
                run_id: term === "1268" ? stats.vector : head.run_id,
                published_at: head.published_at,
                complete: true,
              })),
            };
          }
          if (sql.includes("history-courses")) {
            stats.reads++;
            await new Promise((resolve) => setImmediate(resolve));
            if (stats.fail) throw Error("temporarily_unavailable");
            return { rows: [] };
          }
          assert.match(sql, /snapshot_versions/);
          return { rows: [head] };
        },
      };
    },
  };
  return { stats, head, history: referenceReader(pool).history };
}
test("History joins concurrent requests by scope, cohort and selected run vector only", async () => {
  const { stats, history, head } = model();
  const read = () => history("COL", "UGRD", 0);
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(stats.reads, 1);
  assert.deepEqual(first, second);
  assert.match(first.version, /^[a-f0-9]{64}$/);
  assert.equal(first.asOf, head.published_at.toISOString());
  assert.ok(first.terms.every((t) => !t.complete));
  first.terms[0].complete = true;
  assert.ok(!(await read()).terms[0].complete);
  const site = await history("MNS", "UGRD", 0);
  const level = await history("COL", "GRAD", 0);
  assert.equal(site.version, first.version);
  assert.equal(level.version, first.version);
  assert.equal(stats.reads, 3);
  stats.vector = "quarantined";
  const changed = await read();
  assert.notEqual(changed.version, first.version);
  head.published_at = new Date("2026-12-02");
  assert.notEqual((await read()).version, changed.version);
  assert.equal(stats.reads, 5);
  assert.equal(stats.open, 0);
});
test("History refuses private or unbounded inputs, atomically rolls back and never caches failed data", async () => {
  const { stats, history } = model();
  for (const args of [
    ["BAD", "UGRD", 0],
    ["COL", "OTHER", 0],
    ["COL", "UGRD", -1],
    ["COL", "UGRD", 1.5],
    ["COL", "UGRD", historyPageLimit],
    ["COL", "UGRD", "0"],
  ])
    await assert.rejects(history(...args), /not_found|invalid/);
  assert.equal(stats.open, 0);
  assert.equal(stats.reads, 0);
  stats.fail = true;
  await assert.rejects(history("COL", "UGRD", 0), /temporarily_unavailable/);
  assert.equal(stats.rollbacks, 1);
  stats.fail = false;
  assert.deepEqual((await history("COL", "UGRD", 0)).entries, []);
  assert.equal(stats.reads, 2);
  assert.equal(stats.open, 0);
});
test("Missing or partial latest publication cannot fallback to a stale history page", async () => {
  const { history, head } = model();
  await history("COL", "UGRD", 0);
  head.complete = false;
  await assert.rejects(history("COL", "UGRD", 0), /unavailable/);
  head.complete = true;
  head.terms = ["bad"];
  await assert.rejects(history("COL", "UGRD", 0), /unavailable/);
});
