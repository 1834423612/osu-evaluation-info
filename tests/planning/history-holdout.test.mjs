import test from "node:test";
import assert from "node:assert/strict";
import * as history from "../../scripts/planning/history-backtest.mjs";

const row = (code, term, publishedAt, other = {}) => ({
  campus: "MNS",
  code: "BUS " + code,
  term,
  publishedAt,
  reportTerm: term,
  evidence: "grade_observed",
  ...other,
});
const prior = [
  row("1100", "1258", "2026-02-01"),
  row("1200", "1258", "2026-02-01"),
];
const truth = row("1200", "1268", "2027-02-01");
const hold = (extra, mode = "strict") =>
  history.seasonalHoldout([...prior, truth, ...extra], ["1268"], mode);
test("paired rolling holdout scores only releases known before the target and never turns missing truth into a negative", () => {
  const supporting = row("1200", "1248", "2025-02-01");
  const result = hold([supporting, supporting]);
  assert.equal(result.total.comparisons, 1);
  assert.equal(result.total.changed, 1);
  assert.equal(result.total.baselineHits, 0);
  assert.equal(result.total.baselineUnknown, 1);
  assert.equal(result.total.enhancedHits, 1);
  assert.equal(result.total.enhancedUnknown, 0);
  assert.equal(result.folds[0].coverage, "multiple");
  assert.equal(result.folds[0].season, "AU");
  assert.equal(result.folds[0].campus, "MNS");
  assert.deepEqual(
    result,
    history.seasonalHoldout(
      [truth, supporting, ...prior].reverse(),
      ["1268"],
      "strict",
    ),
  );
});
test("unknown publication dates, late grades, target-year lookbacks and other campuses cannot leak into the training window", () => {
  for (const other of [
    { publishedAt: null, lastCorrespondence: "2025-01-01" },
    { publishedAt: "2026-08-01" },
    { reportTerm: "1268", evidence: "enrolled" },
    { campus: "COL" },
    { term: "1242" },
    { evidence: "listed_zero" },
    { inferred: true },
    { term: "1268", reportTerm: "1268" },
  ]) {
    const f = hold([row("1200", "1248", "2025-02-01", other)]);
    assert.equal(f.total.changed, 0, JSON.stringify(other));
    assert.equal(f.total.enhancedUnknown, 1);
  }
  const optional = row("1200", "1248", null, {
    lastCorrespondence: "2025-02-01",
  });
  assert.equal(hold([optional], "correspondence").total.changed, 1);
  assert.throws(
    () => hold([row("1200", "1268", "2025-02-01", { reportTerm: "1248" })]),
    /invalid_season_observation/,
  );
});
test("term labels cannot define a comparison cohort and a loss remains auditable", () => {
  assert.equal(
    history.seasonalHoldout([truth], ["1268"], "strict").total.comparisons,
    0,
  );
  const extra = row("1200", "1248", "2025-02-01");
  const f = history.seasonalHoldout(
    [...prior, extra, { ...truth, code: "BUS 1100" }],
    ["1268"],
    "strict",
  );
  assert.equal(f.total.baselineOnly, 1);
  assert.equal(f.total.enhancedUnknown, 1);
  assert.deepEqual(f.failures, [
    { term: "1268", campus: "MNS", baseline: "BUS 1100", enhanced: "BUS 1200" },
  ]);
});
