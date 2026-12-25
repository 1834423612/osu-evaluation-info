import assert from "node:assert/strict";
import test from "node:test";
import { fixture, course, clause } from "./reference-fixtures.mjs";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";
import {
  compareStudy,
  scenarioId,
  dominates,
  selectScenario,
} from "../../src/lib/planning/study-portfolio.ts";
const a = "TEST 1100",
  b = "TEST 1101",
  z = "TEST 3100";
const identity = () =>
  fixture({ children: [{ options: [a, b] }, z] }, { options: { count: 3 } });
test("B06 | real competing electives and slots remain replayable, normalized switching is preview-only", () => {
  const f = identity(),
    p = solveReference(f),
    before = structuredClone(f);
  const r = compareStudy(f, p);
  assert.equal(r.reason, "distinct");
  assert.ok(r.options.length >= 2 && r.options.length <= 3);
  assert.equal(
    new Set(r.options.map((x) => x.scenarioId)).size,
    r.options.length,
  );
  for (const o of r.options) {
    assert.equal(o.preview.key, p.key);
    assert.deepEqual(o.declaredChanges, []);
    assert.ok(o.preview.timing.length);
    assert.ok(!o.objectives.includes("work"));
    assert.equal(o.metrics.workdays, null);
    assert.equal(
      o.scenarioId,
      scenarioId({
        ...o.preview,
        picks: o.preview.picks
          .toReversed()
          .map((x) => ({ ...x, review: ["display only"] })),
      }),
    );
    const selected = selectScenario(r, o.scenarioId, f);
    assert.equal(selected.preview, o.preview);
    assert.deepEqual(f, before);
    let i = 0;
    const plan = applyReferenceSchedule(f, o.preview, () => "s" + ++i);
    assert.equal(plan.semesters.flatMap((x) => x.courses).length, 2);
  }
  const other = structuredClone(f);
  other.options.limit = 16;
  assert.throws(
    () => selectScenario(r, r.options[1].scenarioId, other),
    /stale/,
  );
  assert.throws(() => selectScenario(r, "stale", f), /stale/);
});
test("B06 | all preferences can collapse into one plan without changing the user's settings", () => {
  const f = fixture(a, { options: { count: 1 } }),
    p = solveReference(f),
    r = compareStudy(f, p);
  assert.equal(r.options.length, 1);
  assert.equal(r.reason, "same");
  const short = compareStudy(f, p, { deadline: 0 });
  assert.equal(short.reason, "incomplete");
  assert.ok(short.limited);
  assert.equal(short.options[0].metrics.lastWindows, null);
  const altered = structuredClone(p);
  altered.picks[0].term = "1298";
  assert.throws(() => compareStudy(f, altered), /stale/);
});
test("B06 | a bound is not evidence of fewer critical windows or a certified workweek", () => {
  const x = { visits: 1, lastWindows: 0, peak: 15, unknown: 0, workdays: null };
  assert.equal(dominates(x, { ...x, visits: 2 }), true);
  assert.equal(dominates(x, { ...x, lastWindows: null, visits: 2 }), false);
  assert.equal(dominates({ ...x, workdays: 1 }, { ...x, visits: 2 }), false);
  assert.equal(dominates(x, x), false);
});
test("B06 | all representatives honor time and campus pins even if a cheaper route exists", () => {
  const f = identity();
  f.options.adjustments = [
    { kind: "term", code: a, term: "1278" },
    { kind: "campus", code: z, campus: "COL" },
  ];
  const p = solveReference(f);
  assert.equal(p.picks.find((x) => x.code === a)?.term, "1278");
  assert.ok(!p.blockedByExisting);
  for (const o of compareStudy(f, p).options) {
    assert.ok(o.preview.picks.some((x) => x.code === a && x.term === "1278"));
    assert.ok(o.preview.picks.some((x) => x.code === z && x.campus === "COL"));
  }
});
test("B06 | optional replacements are considered before claiming a last necessary window", () => {
  const f = fixture(
    { children: [a, b, z] },
    {
      [a]: { terms: ["1272", "1278"] },
      [b]: { terms: ["1278", "1282"] },
      [z]: {
        terms: ["1282"],
        rules: [clause({ op: "any", args: [course(a), course(b)] })],
      },
      options: { count: 3 },
    },
  );
  const p = solveReference(f),
    r = compareStudy(f, p);
  assert.ok(r.options.length);
  for (const o of r.options)
    if (o.objectives.includes("timing"))
      assert.notEqual(o.metrics.lastWindows, null);
  assert.ok(r.options.every((x) => x.preview.gaps.length === 0));
});
test("A14 | input and public response order cannot change feasibility or the selected assignment", () => {
  const f = identity();
  const read = (f) => {
    const p = solveReference(f);
    return [
      scenarioId(p),
      p.report.result,
      p.report.reasons.map((r) => r.code).sort(),
      p.gaps.length,
      compareStudy(f, p)
        .options.map((o) => o.scenarioId)
        .sort(),
    ];
  };
  const before = read(f);
  f.catalog.offerings.reverse();
  for (const n of f.tree.nodes) n.options.reverse();
  f.catalogs = f.catalogs?.toReversed();
  assert.deepEqual(read(f), before);
});
test("B06 | keep a feasible elective choice even if its heavier load earns no preference", () => {
  const f = fixture(
    { options: [a, b] },
    { [a]: { credits: 1 }, [b]: { credits: 4 }, options: { count: 1 } },
  );
  const p = solveReference(f);
  const result = compareStudy(f, p);
  assert.deepEqual(result.options.map((x) => x.preview.picks[0].code).sort(), [
    a,
    b,
  ]);
  assert.deepEqual(
    result.options.find((x) => x.preview.picks[0].code === b).objectives,
    [],
  );
});
test("B06 | an earlier trial never edits the current plan or assumes a lock disappeared", () => {
  const f = fixture(
    { children: [a, z] },
    {
      [z]: { rules: [clause(course(a))] },
      options: {
        count: 3,
        adjustments: [{ kind: "term", code: a, term: "1278" }],
      },
    },
  );
  const p = solveReference(f);
  const baseline = structuredClone(f);
  const trial = compareStudy(f, p).trials.find((r) => r.code === a);
  assert.equal(trial.status, "locked");
  assert.equal(trial.from, "1278");
  assert.deepEqual(f, baseline);
  assert.equal(p.picks.find((x) => x.code === a).term, "1278");
});
