import test from "node:test";
import assert from "node:assert/strict";
import { meter, summarize, phase, planMetrics } from "./benchmark-metrics.mjs";

test("history benchmark separates concurrent calls in the same cache domain", async () => {
  const traces = [];
  const pool = {
    async connect() {
      return {
        async query(sql) {
          await new Promise((r) => setImmediate(r));
          if (sql === "ROLLBACK")
            throw Object.assign(Error("injected"), { code: "57014" });
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const { domain, run } = meter(pool);
  const shared = domain();
  await Promise.all(
    [["COMMIT"], ["BEGIN ISOLATION LEVEL REPEATABLE READ", "ROLLBACK"]].map(
      async (sql) => {
        let t = {};
        traces.push(t);
        await run(t, async () => {
          const c = await shared.connect();
          try {
            for (const q of sql) await c.query(q);
          } catch (e) {
            assert.equal(e.code, "57014");
          } finally {
            c.release();
          }
        });
      },
    ),
  );
  assert.deepEqual(
    traces.map((t) => [t.calls, t.returned, t.timeouts]),
    [
      [1, 1, 0],
      [2, 1, 1],
    ],
  );
  assert.equal(phase("ROLLBACK TO SAVEPOINT history_decisions"), "fallback");
  assert.throws(() => phase("SELECT future_template()"), /Unclassified/);
});

test("history benchmark retains failures and reports p99 only after 1000 measurements", () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    ms: i + 1,
    ok: true,
    calls: 4,
    hit: true,
    returned: 1,
  }));
  assert.equal(summarize(rows).reader.p99, 990);
  const limited = summarize([
    ...rows.slice(0, 9),
    { ok: false, error: "57014", calls: 5, timeouts: 1, returned: 1 },
  ]);
  assert.equal(limited.reader.p99, null);
  assert.equal(limited.n, 10);
  assert.equal(limited.failures, 1);
  assert.equal(limited.timeouts, 1);
  assert.equal(limited.reader.max, 9);
  assert.equal(limited.hits, 9);
});

test("history plan keeps root buffers distinct from child loops", () => {
  const m = planMetrics({
    Plan: {
      "Temp Written Blocks": 5,
      Plans: [
        {
          "Node Type": "Index Scan",
          "Actual Rows": 3,
          "Plan Rows": 1,
          "Actual Loops": 4,
          "Temp Written Blocks": 4,
        },
      ],
    },
  });
  assert.equal(m.tempWrite, 5);
  assert.equal(m.nodes[1].rows, 12);
  assert.equal(m.nodes[1].ratio, 3);
});
