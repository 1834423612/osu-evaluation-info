import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
const goal = {
  entry: "1268",
  graduation: "1302",
  education: "auto",
  admission: "admitted",
};
function student(options = {}) {
  const f = fixture(
    {
      children: [
        "MATH 1151",
        "STAT 2450.01",
        "MATH 2153",
        "CSE 1100",
        "HISTORY 2200",
        "HISTORY 2210",
      ],
    },
    {
      "MATH 2153": { rules: [clause(course("MATH 1151"))] },
      "STAT 2450.01": { title: "Statistics and analysis" },
    },
  );
  Object.assign(f.options, {
    limit: 9,
    sensitive: [],
    heavyLimit: 20,
    degree: { ...goal, ...options },
  });
  Object.assign(f.tree.program, {
    career: "UGRD",
    category: "major",
    college: "Example",
    degree: "Bachelor of Science",
  });
  return f;
}
test("less math at a time spreads pressure without omitting requirements", () => {
  const input = student({ pace: { quantitative: "gentle" } });
  const r = solveReference(input);
  assert.equal(r.picks.length, 6);
  assert.equal(
    new Set(r.picks.filter((p) => p.heavy).map((p) => p.term)).size,
    3,
  );
  assert.ok(
    r.picks
      .filter((p) => p.heavy)
      .every((p) => p.demands.includes("quantitative")),
  );
  input.options.degree.pace = { reading: "gentle" };
  const reading = solveReference(input);
  assert.equal(reading.picks.filter((p) => p.heavy).length, 2);
  assert.notEqual(reading.key, r.key);
});
test("a named challenge flags its direct sequels without excluding the whole department", () => {
  const f = student();
  f.options.sensitive = ["MATH 1151"];
  f.tree.nodes[4].options = ["MATH 1120"];
  const r = solveReference(f);
  assert.ok(
    r.picks.some(
      (p) => p.code === "MATH 2153" && p.demands.includes("related"),
    ),
  );
  assert.equal(r.picks.filter((p) => p.heavy).length, 1);
});
test("tolerance is soft unless a maximum is explicit, and cannot change a student's requirements", () => {
  const f = student({ pace: { quantitative: "gentle" } });
  f.options.count = 1;
  f.options.limit = 18;
  const both = solveReference(f);
  assert.equal(both.picks.filter((p) => p.heavy).length, 2);
  f.options.heavyLimit = 1;
  const bounded = solveReference(f);
  assert.equal(bounded.picks.filter((p) => p.heavy).length, 1);
  assert.ok(bounded.gaps.length);
});
test("pace can choose a lighter elective and cannot violate a course minimum", () => {
  const f = fixture({ title: "Elective", options: ["MATH 1151", "ART 2000"] });
  f.options.sensitive = [];
  f.options.degree = { ...goal, pace: { quantitative: "gentle" } };
  let picks = solveReference(f).picks;
  assert.deepEqual(
    picks.map((p) => p.code),
    ["ART 2000"],
  );
  f.options.degree.pace = { quantitative: "confident", studio: "gentle" };
  picks = solveReference(f).picks;
  assert.deepEqual(
    picks.map((p) => p.code),
    ["MATH 1151"],
  );
});

test("unused difficult alternatives do not mark a course taken on a different path", () => {
  const f = fixture(
    { children: ["ART 2000", "PHILOS 3200"] },
    {
      "PHILOS 3200": {
        rules: [
          clause({
            op: "any",
            args: [course("MATH 1151"), course("ART 2000")],
          }),
        ],
      },
    },
  );
  Object.assign(f.options, { degree: goal, sensitive: ["MATH 1151"] });
  const next = solveReference(f).picks.find((x) => x.code === "PHILOS 3200");
  assert.deepEqual(next.prerequisites, ["ART 2000"]);
  assert.deepEqual(next.demands, []);
});
test("a specific hard course carries a fading hint two steps down its selected path only", () => {
  const f = fixture(
    {
      children: [
        "MATH 1151",
        "ENGR 2201",
        "ENGR 3100",
        "ENGR 4100",
        "ENGR 2110",
      ],
    },
    {
      "ENGR 2201": { rules: [clause(course("MATH 1151"))] },
      "ENGR 3100": { rules: [clause(course("ENGR 2201"))] },
      "ENGR 4100": { rules: [clause(course("ENGR 3100"))] },
    },
  );
  Object.assign(f.options, { degree: goal, sensitive: ["MATH 1151"] });
  const plan = solveReference(f);
  assert.equal(plan.picks.length, 5);
  const hints = (code) => plan.picks.find((x) => x.code === code)?.demands;
  assert.deepEqual(hints("ENGR 2201"), ["related"]);
  assert.deepEqual(hints("ENGR 3100"), ["related"]);
  assert.deepEqual(hints("ENGR 4100"), []);
  assert.deepEqual(hints("ENGR 2110"), []);
  assert.equal(
    plan.terms.reduce((s, t) => s + t.heavy, 0),
    1,
  );
});
test("do not mark an unneeded side of an OR just because both courses are scheduled", () => {
  const f = fixture(
    { children: ["MATH 1151", "HISTORY 2050", "SOCWORK 3120"] },
    {
      "MATH 1151": { terms: ["1288"] },
      "HISTORY 2050": { terms: ["1272"] },
      "SOCWORK 3120": {
        terms: ["1278"],
        rules: [
          clause({
            op: "any",
            args: [course("MATH 1151"), course("HISTORY 2050")],
          }),
        ],
      },
    },
  );
  Object.assign(f.options, { degree: goal, sensitive: ["MATH 1151"] });
  const result = solveReference(f).picks.find((x) => x.code === "SOCWORK 3120");
  assert.deepEqual(result?.prerequisites, ["HISTORY 2050"]);
  assert.deepEqual(result?.demands, []);
});
