import test from "node:test";
import assert from "node:assert/strict";
import {
  optimizePlacement,
  validateAssignment,
  units,
} from "../../src/lib/planning/reference-optimizer.ts";
import { studentPreferences } from "../../src/lib/planning/study-preferences.ts";

function schedule(choices, existing = [], width = 4096, capacity = 8) {
  const base = [0, 1].map((at) => ({
    amount: units(
      existing.filter((v) => v.at === at).reduce((s, v) => s + v.hours, 0),
    ),
    heavy: 0,
    effort: 0,
    blocked: false,
  }));
  const variables = choices.map(
    ([code, hours, areas = [], constrained], priority) => ({
      code,
      priority,
      path: "0." + priority,
      slots: (constrained === undefined ? [0, 1] : [constrained]).map((at) => ({
        at,
        areas,
        amount: units(hours),
        heavy: 0,
        effort: 0,
        depends: [],
        excludes: [],
        review: [],
        observedTerm: "1272",
        projected: false,
        timingCost: at === priority % 2 ? 0 : 12,
      })),
    }),
  );
  const problem = {
    base,
    existingMix: existing,
    capacity: units(capacity),
    heavyLimit: 1,
    fixed: {},
    variables,
  };
  const s = optimizePlacement(problem, width);
  const chosen = Object.fromEntries(
    Object.entries(s.selection)
      .filter(([, v]) => !!v)
      .map(([k, v]) => [k, v.at]),
  );
  assert.equal(s.omitted, 0);
  assert.equal(validateAssignment(problem, chosen), true);
  return chosen;
}
test("course sequences are not displaced for diversity, but flexible sections can break up a subject block", () => {
  for (const width of [2, 4096]) {
    const v = schedule(
      [
        ["CSE 2000", 2],
        ["ART 2300", 2],
        ["CSE 3000", 2],
        ["HIST 2201", 2],
        ["CSE 4000", 2],
        ["MUS 2000", 2],
      ],
      [],
      width,
      6,
    );
    const cs = Object.entries(v)
      .filter(([k]) => k.startsWith("CSE"))
      .map(([, i]) => i);
    assert.equal(new Set(cs).size, 2);
  }
  const must = schedule([
    ["CSE 2000", 2, [], 1],
    ["CSE 3000", 2, [], 1],
    ["CSE 4000", 2, [], 1],
  ]);
  assert.deepEqual(Object.values(must), [1, 1, 1]);
});
test("the count of separate small courses matters even when the total credit hours look balanced", () => {
  const v = schedule(
    Array.from({ length: 6 }, (_, i) => ["CLASS 110" + i, 1]),
    [{ code: "TEST 1110", at: 0, hours: 6, areas: [] }],
  );
  assert.ok(Object.values(v).filter((t) => t === 1).length <= 5);
});
test("a confirmed lab shapes the remaining courses without locking the other term", () => {
  const existing = [
    { at: 0, hours: 3, areas: ["laboratory"], code: "PHYS 1001" },
    { at: 1, hours: 3, areas: [], code: "COMM 1100" },
  ];
  const v = schedule(
    [
      ["CHEM 1000", 3, ["laboratory"]],
      ["ENGLISH 1110", 3, ["writing"]],
    ],
    existing,
  );
  assert.equal(v["CHEM 1000"], 1);
  assert.equal(v["ENGLISH 1110"], 0);
});
test("familiar domains stop competing for time, named challenges remain hard even in the same area", () => {
  const prefs = studentPreferences({
    sensitive: ["MATH 1151"],
    degree: { pace: { quantitative: "confident", laboratory: "gentle" } },
  });
  assert.deepEqual(prefs.load("MATH 1131").areas, []);
  assert.equal(prefs.load("MATH 1151").heavy, 1);
  assert.deepEqual(prefs.load("PHYSICS 1250", { title: "Lab Physics" }).areas, [
    "laboratory",
  ]);
});
