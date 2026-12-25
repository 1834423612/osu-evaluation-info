import test from "node:test";
import assert from "node:assert/strict";
import { fixture, studySample, record } from "./reference-fixtures.mjs";
import * as api from "../../src/lib/planning/reference-solver.ts";
import { assessStudy } from "../../src/lib/planning/study-assessment.ts";
const f = fixture({ children: ["TEST 1100"] });
test("B01 | separate actual time and node caps from missing evidence", () => {
  assert.equal(typeof assessStudy, "function");
  for (const [opts, limit] of [
    [{ nodes: 0 }, "nodes"],
    [{ deadline: 0 }, "time"],
  ]) {
    const a = assessStudy(f, api.solveReference(f, opts));
    assert.ok(a.limits.includes(limit));
    assert.notEqual(a.coverage, "covered");
    assert.equal(a.search.optimal, false);
  }
  const p = api.solveReference(f);
  p.report.limitedBy = ["missing_evidence"];
  p.report.evidence.eligibility = "unknown";
  const a = assessStudy(f, p);
  assert.equal(a.certainty, "insufficient");
  assert.ok(!a.findings.some((i) => i.code === "search_incomplete"));
});
test("B01 | retain witness on truncated search, distinguish output and scope", () => {
  const p = api.solveReference(f);
  p.report.limitedBy = ["beam", "beam"];
  p.report.outputTruncated = true;
  const a = assessStudy(f, p);
  assert.equal(a.coverage, "covered");
  assert.equal(a.search.optimal, false);
  assert.deepEqual(a.limits, ["beam"]);
  assert.equal(a.search.outputTruncated, true);
  for (const status of ["cancelled", "invalid_input"]) {
    const b = assessStudy(f, { ...p, report: { ...p.report, result: status } });
    assert.equal(b.apply, "blocked");
    assert.equal(b.witnessEndTerm, null);
  }
  const b = assessStudy(f, {
    ...p,
    report: {
      ...p.report,
      scope: "route",
      result: "infeasible",
      proof: "exhaustive",
    },
  });
  assert.notEqual(b.coverage, "covered");
  assert.equal(b.search.scope, "route");
  assert.equal(
    assessStudy(f, { ...p, report: undefined }).certainty,
    "insufficient",
  );
});
test("A13 | raw checks and flagged courses are separate from stable root causes and degree scope", () => {
  const [input, p] = studySample();
  p.degree = [{ state: "missing", key: "F4", codes: [], conditional: false }];
  p.checks.push({ ...p.checks[0] });
  const a = assessStudy(input, p);
  assert.equal(a.counts.checks, 24);
  assert.equal(a.counts.flaggedCourses, 29);
  assert.equal(a.coverage, "partial");
  assert.ok(a.findings.some((i) => i.code === "degree_unmapped"));
  assert.equal(a.counts.distinctIssues, a.findings.length);
  const before = a.counts.distinctIssues;
  p.checks.push({ ...p.checks[0], path: "independent" });
  assert.equal(assessStudy(input, p).counts.distinctIssues, before + 1);
});
test("B01 | locked overload cannot be acknowledged away", () => {
  const input = fixture({ children: ["TEST 1100"] });
  record(input, "TEST 1100", "in-progress", "Spring2027", 10);
  const a = assessStudy(input, api.solveReference(input));
  assert.equal(a.apply, "blocked");
  assert.equal(a.certainty, "blocked");
});
test("B01 | a publication mismatch or unknown result never authorizes an empty witness", () => {
  const p = api.solveReference(f);
  assert.equal(assessStudy(f, { ...p, publication: "old" }).apply, "blocked");
  assert.equal(
    assessStudy(f, {
      ...p,
      report: { ...p.report, result: "unknown", proof: "none" },
      picks: [],
    }).apply,
    "blocked",
  );
});
