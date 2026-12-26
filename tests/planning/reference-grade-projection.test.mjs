import assert from "node:assert/strict";
import test from "node:test";
import { projectOfferings } from "../../src/lib/planning/reference-offerings.ts";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";
import { clause, course, fixture, record } from "./reference-fixtures.mjs";

const target = "CSE 2123";
const prior = "CSE 1223";
function project(expression) {
  const [offering] = projectOfferings(
    [
      {
        code: target,
        term: "1272",
        course_id: "1234",
        offering_number: "1",
        title: "Programming",
        career: "Undergraduate",
        active: "A",
        lo: "3",
        hi: "3",
        fetched_at: new Date("2026-12-12"),
        verified: true,
        clauses: [clause(expression)],
      },
    ],
    "COL",
  );
  return offering;
}

test("A07 | a projected prerequisite keeps its minimum grade through solve and apply", () => {
  const f = fixture(
    { children: [prior, target] },
    { terms: ["1272"], options: { count: 1 } },
  );
  f.catalog.offerings[1] = project({ ...course(prior), grade: "C" });
  record(f, prior, "completed", "Autumn2026", 3);
  const attempt = f.plan.semesters[0].courses[0];
  const save = (p) =>
    applyReferenceSchedule(f, p, () => "new", { acknowledge: true });

  const unknown = solveReference(f);
  assert.equal(unknown.picks[0].conditional, true);
  assert.throws(() => save(unknown), /no_exact_placements/);
  attempt.bdpGrade = "D";
  assert.equal(solveReference(f).picks.length, 0);
  attempt.bdpGrade = "C";
  const met = solveReference(f);
  assert.deepEqual(
    met.picks.map((p) => p.code),
    [target],
  );
  assert.doesNotThrow(() => save(met));
});

test("A07 | nested course and family grades survive without parser metadata", () => {
  const projected = project({
    op: "any",
    args: [
      { ...course(prior), grade: "C-", raw: "PRIVATE" },
      { ...course("CSE 1223.XX"), grade: "B+", raw: "PRIVATE" },
    ],
  });
  assert.deepEqual(projected.rules[0].expression, {
    op: "any",
    args: [
      { op: "course", code: prior, grade: "C-" },
      { op: "pattern", code: "CSE 1223.XX", grade: "B+" },
    ],
  });
  const normalized = project({ ...course(prior), grade: " c− " });
  assert.equal(normalized.rules[0].expression.grade, "C-");
});

test("A07 | an invalid minimum stays unverified even with a posted A", () => {
  const f = fixture(
    { children: [prior, target] },
    { terms: ["1272"], options: { count: 1 } },
  );
  record(f, prior, "completed", "Autumn2026", 3, { bdpGrade: "A" });
  for (const grade of ["PRIVATE", "A+", "D-", "E", "S", 2]) {
    for (const raw of [
      { ...course(prior), grade },
      { op: "minimum_grade", arg: course(prior), grade },
    ]) {
      const row = project(raw);
      assert.doesNotMatch(JSON.stringify(row), /PRIVATE/);
      f.catalog.offerings[1] = row;
      const preview = solveReference(f);
      assert.equal(preview.picks[0].conditional, true, JSON.stringify(raw));
      assert.throws(
        () =>
          applyReferenceSchedule(f, preview, () => "new", {
            acknowledge: true,
          }),
        /no_exact_placements/,
      );
    }
  }
});
