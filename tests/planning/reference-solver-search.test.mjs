import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  rule,
  record,
  clause,
  course,
} from "./reference-fixtures.mjs";
import * as planner from "../../src/lib/planning/reference-solver.ts";
import {
  optimizePlacement,
  validateAssignment,
} from "../../src/lib/planning/reference-optimizer.ts";
import { boardCourses } from "../../src/lib/planning/workspace.ts";
import { planSchema } from "../../src/lib/planning/model.ts";

const A = "CSE 1100",
  B = "CSE 1101",
  C = "CSE 1102";
const codes = (n) => Array.from({ length: n }, (_, i) => "TEST " + (1000 + i));
function bottleneck(n = 13) {
  const options = codes(n);
  return fixture(
    { children: [{ options }, A] },
    {
      options: { count: 2, limit: 3 },
      [A]: { terms: ["1272"] },
      ...Object.fromEntries(
        options.map((code, i) => [
          code,
          { terms: [i === n - 1 ? "1278" : "1272"] },
        ]),
      ),
    },
  );
}
const { studyProblems, solveReference, applyReferenceSchedule } = planner;
test("M05 widen a truncated route pool and recompile the thirteenth choice on save", () => {
  const input = bottleneck();
  assert.equal(studyProblems(input).choices.length, 12);
  const result = solveReference(input);
  assert.deepEqual(
    result.picks.map((x) => x.code),
    [A, "TEST 1012"],
  );
  assert.equal(result.report.result, "feasible");
  assert.equal(result.search.evaluated, 13);
  const plan = applyReferenceSchedule(input, result, () => crypto.randomUUID());
  assert.equal(boardCourses(plan).length, 2);
  const shallow = solveReference(input, { maxWidth: 12 });
  assert.equal(shallow.report.result, "unknown");
  assert.ok(shallow.report.limitedBy.includes("route"));
  assert.equal(studyProblems(input, { width: 120 }).choices.length, 13);
});
test("M05 oversized first branch does not conceal a smaller route with a catalog gap", () => {
  const large = { children: codes(181) },
    small = { children: [A, B, C, "NONE 9999"] };
  const input = fixture(
    { children: [large, small], rules: [rule("anyxof", 1)] },
    { "NONE 9999": { terms: [] }, options: { count: 2, limit: 6 } },
  );
  assert.deepEqual(
    studyProblems(input).choices.map((r) => r.problem.variables.length),
    [181, 3],
  );
  const result = solveReference(input);
  assert.deepEqual(result.picks.map((p) => p.code).sort(), [A, B, C]);
  assert.equal(result.search.oversized, 1);
  assert.equal(result.report.optimal, false);
  assert.ok(result.gaps.length);
  assert.equal(result.report.result, "unknown");
  const skipped = solveReference(fixture(large));
  assert.equal(skipped.gaps.at(-1).kind, "limit");
  assert.equal(skipped.search.evaluated, 0);
  assert.equal(skipped.report.result, "unknown");
  const complete = { children: [A, B, C] };
  for (const children of [
    [large, complete],
    [complete, large],
  ]) {
    const f = fixture(
      { children, rules: [rule("anyxof", 1)] },
      { options: { count: 2, limit: 6 } },
    );
    const feasible = solveReference(f);
    assert.deepEqual(feasible.picks.map((p) => p.code).sort(), [A, B, C]);
    assert.equal(feasible.report.result, "feasible");
    assert.equal(feasible.report.optimal, false);
    assert.ok(feasible.report.limitedBy.includes("route"));
    assert.equal(feasible.search.oversized, 1);
    assert.equal(feasible.search.evaluated, 1);
  }
});
test("M06 budgets stop within a route and never turn partial work into an impossibility proof", () => {
  for (const n of [7, 8, 17, 18, 54, 55, 84, 85, 180, 181]) {
    const input = fixture(
      { children: codes(n) },
      { options: { count: 1, limit: 6 } },
    );
    const r = solveReference(input, { nodes: 5 });
    assert.ok(r.expanded <= 5, String(n));
    assert.equal(r.report.result, "unknown");
    assert.equal(r.report.optimal, false);
    assert.ok(r.report.limitedBy.includes(n > 180 ? "route" : "nodes"));
    assert.ok(r.picks.length <= 2);
  }
  for (const n of [11, 12, 13]) {
    const input = bottleneck(n);
    assert.equal(solveReference(input).picks.length, 2);
  }
  const input = fixture(
    { children: [A, B] },
    { [A]: { rules: [clause(course(B), "concurrent")] } },
  );
  const problem = studyProblems(input).choices[0].problem;
  for (const nodes of [0, 1, 4, 5, 6, 7, 11, 15, 29, 30, 31]) {
    const r = optimizePlacement(problem, 4096, { nodes });
    assert.ok(r.expanded <= nodes);
    const taken = Object.fromEntries(
      Object.entries(r.selection)
        .filter(([, x]) => x)
        .map(([c, x]) => [c, x.at]),
    );
    assert.ok(validateAssignment(problem, taken));
    if (r.selection[A]) assert.equal(r.selection[A].at, r.selection[B]?.at);
  }
  assert.throws(() => solveReference(input, { nodes: -1 }));
  assert.throws(() => studyProblems(input, { width: 257 }));
});
test("M10 a change of applicable rules, version status or offerings invalidates the preview before applying", () => {
  for (const change of [
    (f) => (f.tree.program.hold = true),
    (f) => (f.tree.version.state = "metadata_only"),
    (f) => (f.tree.nodes[0].excluded = [A]),
    (f) => (f.catalog.offerings[0].credits = 2),
    (f) => (f.catalog.offerings[0].campus = "MNS"),
    (f) => (f.catalog.publication = "other"),
    (f) => (f.catalog.status = "unavailable"),
  ]) {
    const f = fixture(A),
      preview = solveReference(f);
    const before = structuredClone(f.plan);
    change(f);
    assert.throws(
      () => applyReferenceSchedule(f, preview, () => crypto.randomUUID()),
      /stale_preview/,
    );
    assert.deepEqual(f.plan, before);
  }
});
test("M11 save, reopen and recalculate never move locked or historical rows", () => {
  const input = record(
    fixture({ children: [A, B, C] }, { [B]: { rules: [clause(course(A))] } }),
    A,
    "completed",
    "Autumn2026",
  );
  const initial = solveReference(input);
  input.plan = applyReferenceSchedule(
    input,
    initial,
    () => crypto.randomUUID(),
    { acknowledge: true },
  );
  const saved = JSON.parse(JSON.stringify(input.plan));
  for (let i = 0; i < 3; i++) {
    input.plan = planSchema.parse(JSON.parse(JSON.stringify(input.plan)));
    const next = solveReference(input);
    assert.equal(next.picks.length, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(input.plan)), saved);
  }
  const stale = solveReference(input);
  input.plan.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.number === "1101").title = "local edit";
  const edit = structuredClone(input.plan.semesters);
  const saveLinks = (preview) =>
    applyReferenceSchedule(input, preview, () => crypto.randomUUID(), {
      acknowledge: true,
      links: preview.matches.filter((m) => !m.linked),
    });
  assert.throws(() => saveLinks(stale), /stale_preview/);
  const fresh = solveReference(input);
  assert.deepEqual(
    fresh.matches.filter((m) => !m.linked).map((m) => m.code),
    [A],
  );
  input.plan = saveLinks(fresh);
  assert.deepEqual(input.plan.semesters, edit);
  assert.equal(boardCourses(input.plan).length, 3);
  assert.equal(solveReference(input).picks.length, 0);
});
