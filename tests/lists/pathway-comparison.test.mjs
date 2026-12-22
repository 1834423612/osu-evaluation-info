import assert from "node:assert/strict";
import test from "node:test";
import {
  readPathway,
  materialize,
} from "../../scripts/planning/pathway-fixture.mjs";
import {
  compareSchedules,
  groupYears,
  mapSwaps,
  summaryOf,
} from "../../src/lib/lists/pathway-comparison.ts";
import { pathwayIndex } from "../../scripts/planning/pathway-fixture.mjs";
const finance = readPathway("FINANCE-BS");
const base = materialize(finance, "standard");

test("a second plan is aligned by academic term including summers, never by position", () => {
  const stats = materialize(finance, "statistics");
  const d = compareSchedules(base, stats);
  assert.equal(d.terms.length, 9);
  assert.deepEqual(
    d.terms.filter((t) => t.delta).map((t) => [t.key, t.delta]),
    [
      ["1272", -4],
      ["1274", 4],
    ],
  );
  assert.deepEqual(
    d.changes.map((c) => [c.original, c.from?.key, c.to?.key, c.to?.transfer]),
    [["STAT 1430.01", "1272", "1274", true]],
  );
  assert.equal(summaryOf(stats).summerCount, 1);
  assert.equal(summaryOf(stats).hours, 122);
  assert.equal(summaryOf(stats).summerHours, 4);
  assert.equal(summaryOf(stats).peak, 16);
  assert.equal(groupYears(d.terms)[0].terms.at(-1).key, "1274");
  assert.equal(groupYears(d.terms)[1].terms[0].key, "1278");
});

test("equal hours, a swap, a different location and an added class are independent differences", () => {
  const swaps = mapSwaps(finance, "standard", [
    "CIVICLL 2120",
    "not a course",
    "__proto__",
  ]);
  assert.deepEqual(swaps, { "HISTORY 2003": "CIVICLL 2120" });
  const changed = materialize(finance, "standard", swaps);
  assert.equal(
    compareSchedules(base, changed).changes[0].to.code,
    "CIVICLL 2120",
  );
  const same = structuredClone(changed);
  same[0].items[0].transfer = true;
  assert.equal(compareSchedules(changed, same).changes.length, 1);
  const m = compareSchedules(materialize(finance, "math"), base);
  assert.ok(
    m.changes.some((x) => x.original === "MATH 1148" && x.from && !x.to),
  );
});

test("every pair of pathways reconciles displayed totals, term keys and four academic years", () => {
  for (const p of pathwayIndex) {
    const data = readPathway(p.code);
    const list = p.variants.map((v) => materialize(data, v.id));
    for (const a of list)
      for (const b of list) {
        const comparison = compareSchedules(a, b);
        assert.equal(groupYears(comparison.terms).length, 4, p.code);
        assert.equal(
          comparison.terms.reduce((n, t) => n + t.delta, 0),
          summaryOf(b).hours - summaryOf(a).hours,
          p.code,
        );
        assert.equal(comparison.changes.length === 0, a === b, p.code);
        assert.deepEqual(
          comparison.terms.map((t) => t.key),
          [...new Set([...a, ...b].map((t) => t.key))].sort(),
        );
      }
  }
});
