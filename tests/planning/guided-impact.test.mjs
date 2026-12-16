import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course, record } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import {
  comparisonRequest,
  workloadSummary,
  courseChanges,
} from "../../src/lib/planning/study-impact.ts";
function example() {
  const f = fixture(
    { children: ["MATH 1151", "STAT 2450.01", "CSE 2100"] },
    {
      "CSE 2100": { rules: [clause(course("MATH 1151"))] },
      "MATH 1151": { terms: ["1272"] },
      "STAT 2450.01": { terms: ["1272"] },
    },
  );
  Object.assign(f.options, {
    limit: 12,
    sensitive: ["MATH 1151"],
    heavyLimit: 1,
    degree: {
      entry: "1268",
      graduation: "1288",
      admission: "admitted",
      education: "legacy",
      pace: { quantitative: "gentle" },
      interests: ["COMM"],
    },
  });
  return f;
}
test("a counterfactual relaxes only the chosen maximum, with the same plan, campus, constraints and sensitive subjects", () => {
  const f = example();
  const before = structuredClone(f);
  const current = solveReference(f),
    request = comparisonRequest(f);
  assert.equal(request.mode, "uncapped");
  assert.deepEqual(request.input, {
    ...f,
    options: { ...f.options, heavyLimit: 20 },
  });
  const other = solveReference(request.input);
  assert.deepEqual(f, before);
  assert.equal(current.picks.length, 2);
  assert.equal(other.picks.length, 3);
  const a = workloadSummary(f, current, current),
    b = workloadSummary(f, current, other);
  assert.equal(a.stacked, 0);
  assert.equal(b.stacked, 1);
  assert.equal(b.peak, 2);
  assert.equal(b.terms[0].count, 2);
  assert.equal(b.terms[0].names.length, 2);
  assert.equal(b.related, 1);
  assert.deepEqual(
    courseChanges(current, other).map((x) => x.code),
    ["STAT 2450.01"],
  );
});
test("both plans use the same workload cues, keep existing courses and preserve elective interests", () => {
  const f = example();
  f.options.heavyLimit = 20;
  record(f, "MATH 1900", "completed", "Spring2027", 1);
  const current = solveReference(f);
  const other = comparisonRequest(f);
  assert.equal(other.mode, "ordinary");
  assert.deepEqual(other.input.options.sensitive, []);
  assert.deepEqual(other.input.options.degree.pace, {});
  assert.deepEqual(other.input.options.degree.interests, ["COMM"]);
  const result = solveReference(other.input);
  assert.equal(result.terms[0].heavy, 0);
  const b = workloadSummary(f, current, result);
  assert.equal(b.terms[0].count, 3);
  assert.equal(b.terms[0].locked, 1);
  assert.equal(comparisonRequest(other.input), null);
});
test("only a direct challenge uses the hard cap; time and additional content changes are reported separately", () => {
  const f = example(),
    p = solveReference(f);
  const shifted = structuredClone(p);
  shifted.picks[0].term = "1288";
  shifted.picks.pop();
  const changes = courseChanges(p, shifted);
  assert.equal(changes.filter((c) => c.after && c.before).length, 1);
  assert.equal(changes.filter((c) => !c.after).length, 1);
  assert.deepEqual(courseChanges(p, p), []);
});
