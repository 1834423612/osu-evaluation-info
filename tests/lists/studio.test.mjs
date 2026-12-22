import test from "node:test";
import assert from "node:assert/strict";
import {
  blankPlan,
  moveSemester,
  nextRegularTerm,
  planFirst,
  termTotals,
} from "../../src/lib/lists/studio.ts";
import { studySchema } from "../../src/lib/lists/model.ts";
import { readPathway } from "../../scripts/planning/pathway-fixture.mjs";
import { studyFrom } from "../../src/lib/lists/study.ts";
const psych = studyFrom(readPathway("PSYCH-BS"), "zh");
test("authors can choose either reader layout without losing terms or versions", () => {
  const draft = blankPlan({ title: "Favorites" }, "en");
  assert.equal(draft.title, undefined);
  assert.equal(planFirst(draft.study), false);
  assert.equal(planFirst(psych), true);
  for (const presentation of ["sections", "plan"]) {
    const parsed = studySchema.parse({ ...psych, presentation });
    assert.equal(planFirst(parsed), presentation === "plan");
    assert.deepEqual(parsed.versions, studySchema.parse(psych).versions);
  }
});
test("a spring term continues in autumn and summer is still available explicitly", () => {
  const terms = ["1268", "1272", "1274", "1278"];
  assert.equal(nextRegularTerm("1268", terms), "1272");
  assert.equal(nextRegularTerm("1272", terms), "1278");
  assert.equal(nextRegularTerm("1274", terms), "1278");
  assert.equal(nextRegularTerm("1278", terms), undefined);
});
test("moving all five courses keeps alternatives and notes, and marks changed offerings for review", () => {
  const v = psych.versions[0];
  const original = v.courses.map((c, i) => ({
    ...c,
    score: 4,
    note: "row " + i,
    review: false,
  }));
  assert.equal(original.length, 41);
  assert.deepEqual(
    termTotals(original).map((t) => t.hours),
    [16, 14, 16, 16, 15, 15, 15, 16],
  );
  const summer = moveSemester(original, "1278", "1274");
  const moved = moveSemester(summer, "1274", "1278");
  assert.equal(moved.filter((c) => c.review).length, 5);
  assert.deepEqual(
    moved,
    original.map((c) => ({ ...c, review: c.period === "1278" })),
  );
  assert.deepEqual(termTotals(moved), termTotals(original));
  const merge = moveSemester(summer, "1274", "1272");
  assert.equal(termTotals(merge).find((x) => x.term === "1272").hours, 30);
  assert.equal(moveSemester(merge, "1272", "1272"), merge);
});
