import test from "node:test";
import assert from "node:assert/strict";
import { studyExport } from "../../src/lib/planning/study-export.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import * as fixtures from "./reference-fixtures.mjs";

test("A00 | synthetic ledger conserves 94 hours and separates nine pins from twenty-six proposals", () => {
  assert.equal(typeof fixtures.studySample, "function");
  const [input, preview] = fixtures.studySample();
  const doc = studyExport(input, preview, "en");
  const rows = doc.terms.flatMap((t) => t.courses);
  assert.deepEqual(
    doc.terms.map((t) => t.totalLoad),
    [16, 16, 12, 13.5, 12.5, 12, 12],
  );
  assert.equal(rows.length, 35);
  assert.equal(rows.filter((r) => r.source === "existing").length, 9);
  assert.equal(rows.filter((r) => r.needsReview).length, 29);
  assert.equal(doc.review.checks, 23);
  assert.equal(
    doc.terms[1].courses.find((r) => r.code === "CSE 1223").campus,
    "COL",
  );
  assert.equal(
    doc.terms.reduce((n, t) => n + t.totalLoad, 0),
    94,
  );
});
test("A01–A04 | remove future pins independently of the solver's eventual choices", () => {
  for (const [variant, n] of [
    [1, 6],
    [2, 8],
    [3, 8],
    [4, 8],
  ]) {
    const [input] = fixtures.studySample(variant);
    const before = structuredClone(input);
    const doc = studyExport(input, solveReference(input), "zh");
    const rows = doc.terms.flatMap((t) => t.courses);
    assert.deepEqual(input, before);
    assert.equal(rows.filter((r) => r.source === "existing").length, n);
    assert.equal(new Set(rows.map((c) => c.code)).size, rows.length);
  }
});
test("B00 | v1 excludes nested private data and retains the public course identity", () => {
  const [input, p] = fixtures.studySample();
  input.plan.semesters[0].courses[0].title = "private-title";
  p.report.reasons = [
    {
      code: "private-code",
      scope: "private-scope",
      evidenceRefs: ["private-ref"],
    },
  ];
  p.checks[0].detail = "private-detail";
  input.plan.documents.push({ id: "private-doc", name: "private-name" });
  p.picks[0].review = ["private-error"];
  const json = JSON.stringify(studyExport(input, p, "zh"));
  assert.doesNotMatch(json, /private-/);
  assert.match(json, /CSE 1223/);
});
