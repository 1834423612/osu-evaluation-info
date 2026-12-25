import { test } from "node:test";
import assert from "node:assert/strict";
import { diffPlans } from "../../src/lib/planning/study-diff.ts";
import { fixture, record } from "./reference-fixtures.mjs";
const a = "TEST 1001.01H",
  b = "TEST 1001.01",
  c = "TEST 1011";
function pick(code, term = "1272", changes = {}) {
  return {
    code,
    term,
    observedTerm: term,
    campus: "COL",
    path: "0",
    review: [],
    prerequisites: [],
    credits: 3,
    ...changes,
  };
}
function plan(picks, changes = {}) {
  return {
    picks,
    terms: [
      { term: "1272", load: 6 },
      { term: "1278", load: 3 },
    ],
    matches: [],
    gaps: [],
    ...changes,
  };
}
test("D01 added, removed, moved, campus and pending changes keep exact course identity", () => {
  const base = plan([pick(a), pick(b)]);
  const next = plan(
    [
      pick(a, "1278", { campus: "MNS", credits: null, estimatedHours: 3 }),
      pick(c),
    ],
    {
      terms: [
        { term: "1272", load: 3 },
        { term: "1278", load: 6 },
      ],
    },
  );
  const original = structuredClone([base, next]);
  const d = diffPlans(base, next);
  assert.deepEqual(
    d.added.map((x) => x.code),
    [c],
  );
  assert.deepEqual(
    d.removed.map((x) => x.code),
    [b],
  );
  assert.deepEqual(d.moved, [{ code: a, from: "1272", to: "1278" }]);
  assert.deepEqual(d.campusChanged, [{ code: a, from: "COL", to: "MNS" }]);
  assert.deepEqual(d.newUnverified, [a]);
  assert.deepEqual(d.termLoadDelta, [
    { term: "1272", delta: -3 },
    { term: "1278", delta: 3 },
  ]);
  assert.equal(d.workdayDelta, null);
  assert.equal(d.riskChanged, null);
  assert.deepEqual([base, next], original);
});
test("D02 repeated attempts use occurrence IDs, then requirements, never array position", () => {
  const first = pick(a, "1272", { instanceId: "x" }),
    second = pick(a, "1278", { instanceId: "y" });
  const d = diffPlans(
    plan([first, second]),
    plan([
      { ...second, term: "1272" },
      { ...first, term: "1278" },
    ]),
  );
  assert.deepEqual(d.moved.map((x) => x.from).sort(), ["1272", "1278"]);
  const left = [
    pick(a, "1272", { path: "0.1" }),
    pick(a, "1278", { path: "0.2" }),
  ];
  assert.deepEqual(diffPlans(plan(left), plan([...left].reverse())).moved, []);
  assert.equal(diffPlans(plan([first]), plan([second])).removed.length, 1);
});
test("D03 a new risk differs from an unknown baseline, reserved hours count, missing evidence is not zero", () => {
  const old = {
    course: a,
    event: "missed",
    outcome: "incomplete",
    provenDelayTerms: null,
  };
  const base = plan([pick(a)], {
    risks: [old],
    terms: [{ term: "1272", load: 2.5, reservedHours: 1.5 }],
  });
  const next = plan([pick(a)], {
    risks: [{ ...old, outcome: "witness_later" }],
    terms: [
      { term: "1272", load: 3 },
      { term: "1278", load: 4 },
    ],
  });
  assert.deepEqual(diffPlans(base, next).riskChanged, [a]);
  assert.deepEqual(diffPlans(base, next).termLoadDelta, [
    { term: "1272", delta: -1 },
    { term: "1278", delta: null },
  ]);
  assert.deepEqual(diffPlans(base, base).riskChanged, []);
  assert.equal(diffPlans(base, plan([])).riskChanged, null);
});
test("D04 only unchanged records and retained explicit choices count as locks", () => {
  const f = record(fixture(a), b, "planned", "Spring2027", 3, {
    id: "private-do-not-export",
  });
  f.options.adjustments = [{ kind: "term", code: a, term: "1272" }];
  const copy = structuredClone(f);
  const p = plan([pick(a)]);
  const fixed = diffPlans(p, p, f, copy);
  assert.equal(fixed.unchangedLocks, 2);
  assert.deepEqual(fixed.assumptionChanged, []);
  copy.options.summer = true;
  copy.options.adjustments = [];
  copy.plan.semesters[0].term = "Autumn2027";
  const changed = diffPlans(p, p, f, copy);
  assert.equal(changed.unchangedLocks, 0);
  assert.deepEqual(changed.assumptionChanged.sort(), ["adjustments", "summer"]);
  assert.ok(!JSON.stringify(changed).includes("private-do-not-export"));
});
test("D05 preserve stationary repeats and do not project local occurrence IDs", () => {
  const left = plan([pick(a), pick(a, "1278")]),
    right = plan([pick(a, "1278"), pick(a, "1282")]);
  assert.deepEqual(diffPlans(left, right).moved, [
    { code: a, from: "1272", to: "1282" },
  ]);
  const row = pick(a, "1272", { instanceId: "private-attempt" });
  assert.ok(
    !JSON.stringify(diffPlans(plan([row]), plan([]))).includes(
      "private-attempt",
    ),
  );
  assert.equal(diffPlans(plan([row]), plan([pick(a)])).removed.length, 0);
});
test("forceTerm trials with the same outcome but a different destination are distinct", () => {
  const trial = (destinationTerm) =>
    plan([pick(a)], {
      terms: ["1272", "1278", "1282"].map((term) => ({ term, load: 3 })),
      risks: [
        {
          course: a,
          term: "1272",
          event: "forceTerm",
          destinationTerm,
          outcome: "incomplete",
        },
      ],
    });
  assert.deepEqual(diffPlans(trial("1278"), trial("1282")).riskChanged, [a]);
  assert.deepEqual(diffPlans(trial("1278"), trial("1278")).riskChanged, []);
});
test("D06 a change in a risk's evidence category or the effective board campus is material", () => {
  const old = {
    course: a,
    validatedTerms: ["1272"],
    unexploredTerms: ["1278"],
  };
  const before = plan([], { risks: [old] });
  const after = plan([], {
    risks: [{ ...old, validatedTerms: ["1278"], unexploredTerms: ["1272"] }],
  });
  assert.deepEqual(diffPlans(before, after).riskChanged, [a]);
  // Losing the only witness matters even if no new probe was run.
  const lost = plan([], { risks: [{ ...old, validatedTerms: [] }] });
  assert.deepEqual(diffPlans(before, lost).riskChanged, [a]);
  const f = record(fixture(a), b, "planned", "Spring2027");
  f.plan.schedule.campuses = { Spring2027: "COL" };
  const copy = structuredClone(f);
  copy.plan.schedule.campuses.Spring2027 = "MNS";
  assert.equal(diffPlans(before, after, f, copy).unchangedLocks, 0);
});
