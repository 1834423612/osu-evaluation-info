import assert from "node:assert/strict";
import test from "node:test";
import { fixture, course, clause, record } from "./reference-fixtures.mjs";
import {
  solveReference,
  studyProblems,
} from "../../src/lib/planning/reference-solver.ts";
import { validateAssignment } from "../../src/lib/planning/reference-optimizer.ts";

const terms = ["1272", "1278", "1282", "1288", "1292", "1298", "1302", "1308"];
const [a, b, c] = ["BASE 1100", "NEXT 2100", "FREE 1100"];
// The expected answers use only the input bitmasks, not the compiled
// predicate, the solver's scoring function or its assignment validator.
function enumerate(allowed, cap, lock) {
  const accepted = new Set();
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) {
        if (i >= j || !(allowed & (1 << j)) || (lock !== null && i !== lock))
          continue;
        if (
          [0, 1, 2].some(
            (t) => 3 * [i, j, k].filter((at) => at === t).length > cap,
          )
        )
          continue;
        accepted.add([i, j, k].join());
      }
  return accepted;
}
test("B09 exhaustive predecessor, lock and capacity cross-check across removals and unrelated credit", () => {
  for (let mask = 1; mask < 8; mask++)
    for (const cap of [3, 6])
      for (const lock of [null, 0, 1, 2])
        for (const unrelated of [false, true]) {
          const f = fixture(
            { children: [a, b, c] },
            {
              terms: terms.slice(0, 3),
              [b]: {
                rules: [clause(course(a))],
                terms: terms.slice(0, 3).filter((_, j) => mask & (1 << j)),
              },
              options: { limit: cap, count: 3 },
            },
          );
          if (unrelated) record(f, "OTHER 1410", "completed", "Autumn2026", 1);
          if (lock !== null)
            record(
              f,
              a,
              "planned",
              ["Spring2027", "Autumn2027", "Spring2028"][lock],
              3,
            );
          const expected = enumerate(mask, cap, lock),
            actual = new Set();
          const { choices } = studyProblems(f);
          for (const { problem } of choices)
            for (let i = 0; i < 3; i++)
              for (let j = 0; j < 3; j++)
                for (let k = 0; k < 3; k++) {
                  if (lock !== null && lock !== i) continue;
                  const selection =
                    lock === null
                      ? { [a]: i, [b]: j, [c]: k }
                      : { [b]: j, [c]: k };
                  if (validateAssignment(problem, selection))
                    actual.add([i, j, k].join());
                }
          const detail = JSON.stringify({ mask, cap, lock, unrelated });
          assert.deepEqual(actual, expected, detail);
          const p = solveReference(f);
          if (expected.size) {
            const selected = Object.fromEntries(
              p.picks.map((x) => [x.code, terms.indexOf(x.term)]),
            );
            assert(
              expected.has(
                [lock ?? selected[a], selected[b], selected[c]].join(),
              ),
              detail,
            );
            assert.notEqual(p.report.result, "infeasible");
          } else assert.notEqual(p.picks.length, lock === null ? 3 : 2, detail);
          assert(actual.isSubsetOf(enumerate(7, 6, null)));
          assert(actual.isSubsetOf(enumerate(mask, cap, null)));
          assert(actual.isSubsetOf(enumerate(mask, 6, lock)));
        }
});
test("B09 actual 7/8, 17/18, 54/55, 84/85 and 180/181 variable inputs degrade without an infeasibility proof", () => {
  for (const n of [7, 8, 17, 18, 54, 55, 84, 85, 180, 181]) {
    const children = Array.from({ length: n }, (_, i) => "TEST " + (1000 + i));
    const f = fixture(
      { children },
      { terms: terms.slice(0, 1), options: { count: 1, limit: 18 } },
    );
    const p = solveReference(f, { nodes: 200 });
    assert.equal(p.search.oversized, n === 181 ? 1 : 0);
    assert.notEqual(p.report.result, "infeasible");
    assert(p.terms.every((t) => t.load <= 18));
    if (n > 180) {
      assert.equal(p.report.optimal, false);
      assert(p.report.limitedBy.includes("route"));
      assert.equal(p.picks.length, 0);
    }
  }
});
test("B09 one through eight terms, empty plans, all locked and zero budget", () => {
  for (let count = 1; count <= 8; count++) {
    const f = fixture(a, { terms, options: { count } });
    const normal = solveReference(f);
    assert.equal(normal.terms.length, count);
    assert.equal(normal.picks.length, 1);
    const limited = solveReference(f, { nodes: 0 });
    assert.equal(limited.report.optimal, false);
    assert.notEqual(limited.report.result, "infeasible");
    record(f, a, "planned", "Spring2027", 3);
    const locked = solveReference(f);
    assert.equal(locked.picks.length, 0);
    assert.equal(locked.terms[0].locked, 3);
  }
});
