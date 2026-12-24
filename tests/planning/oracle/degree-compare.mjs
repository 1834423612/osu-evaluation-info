import assert from "node:assert/strict";
import { fixture, rule, course, clause } from "../reference-fixtures.mjs";
import {
  studyProblems,
  solveReference,
  placementWidth,
} from "../../../src/lib/planning/reference-solver.ts";
import { optimizePlacement } from "../../../src/lib/planning/reference-optimizer.ts";
import { enumerateDegree, signature } from "./degree.mjs";

export function checkDegreeCase(f, collect) {
  const { courses, terms, condition, order, refs, take, limit } = f;
  const opts = Object.fromEntries(
    courses.map((c) => [c.code, { credits: c.credits, terms: c.slots }]),
  );
  const last = courses.at(-1).code;
  opts[last].rules = [
    clause(
      { op: condition, args: refs.map(course) },
      {
        before: "prerequisite",
        by: "prerequisite_or_concurrent",
        together: "concurrent",
      }[order],
    ),
  ];
  const input = fixture(
    {
      children: [
        {
          options: courses.slice(0, -1).map((c) => c.code),
          rules: [
            rule("xfromcourseset", take, "courses", { comparison: "exactly" }),
          ],
        },
        last,
      ],
    },
    { ...opts, terms, options: { limit, count: terms.length } },
  );
  const truth = enumerateDegree(f);
  const batch = studyProblems(input);
  const where = "seed " + f.seed + ", case " + f.id;
  const routes = batch.choices.map((x) =>
    signature(x.problem.variables.map((v) => v.code)),
  );
  assert.deepEqual(
    routes.sort(),
    [...truth.keys()].sort(),
    "route compilation " + where,
  );
  const same = (row, picks) =>
    Object.keys(row.assignment).length === Object.keys(picks).length &&
    Object.entries(picks).every(([code, at]) => row.assignment[code] === at);
  for (const { problem } of batch.choices) {
    const rows = truth.get(signature(problem.variables.map((v) => v.code)));
    const [best] = rows;
    for (const width of [placementWidth(problem.variables.length), 10000]) {
      const actual = optimizePlacement(problem, width);
      const picks = Object.fromEntries(
        Object.entries(actual.selection).flatMap(([code, s]) =>
          s ? [[code, s.at]] : [],
        ),
      );
      assert.ok(
        rows.some((row) => same(row, picks)),
        "invalid placement " + where,
      );
      assert.deepEqual(
        [actual.requiredMissing, actual.omitted, actual.caution, actual.score],
        [best.omitted, best.omitted, 0, best.score],
        "objective " + where,
      );
    }
    collect?.(problem, rows, where);
  }
  const bestMissing = Math.min(
    ...[...truth.values()].map((rows) => rows[0].omitted),
  );
  const result = solveReference(input);
  const picks = Object.fromEntries(
    result.picks.map((p) => [p.code, terms.indexOf(p.term)]),
  );
  assert.equal(
    Object.keys(picks).length,
    result.picks.length,
    "duplicate " + where,
  );
  assert.ok(
    [...truth.values()].some((rows) =>
      rows.some((row) => row.omitted === bestMissing && same(row, picks)),
    ),
    "coverage " + where,
  );
  assert.equal(
    result.report.result === "feasible",
    bestMissing === 0,
    "status " + where,
  );
  return {
    feasible: bestMissing === 0,
    bestMissing,
    routes: routes.length,
    actual: result.report.result,
    expanded: result.expanded,
  };
}
