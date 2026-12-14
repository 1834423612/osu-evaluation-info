import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture, record } from "./reference-fixtures.mjs";
import {
  applyRecommendationBundle,
  recommendCourses,
} from "../../src/lib/planning/recommendation.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { assignRequirement } from "../../src/lib/planning/groups.ts";
import {
  setSemesterCampus,
  placedCatalogEvidence,
} from "../../src/lib/planning/schedule.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";

const a = "CSE 1223",
  b = "CSE 2221",
  term = "Spring2027";
function graduate() {
  const f = fixture(
    { children: [a] },
    { [a]: { career: "Graduate", credits: 6 } },
  );
  Object.assign(f.tree.program, { career: "GRAD", id: 77, code: "TEST-MS" });
  f.catalog.programId = 77;
  f.plan = projectReference(f.plan, f.tree);
  const options = {
    programId: f.plan.programs[0].id,
    currentTerm: "Autumn2026",
    targetTerm: term,
    source: { tree: f.tree, catalog: f.catalog },
    sampleYear: 1,
    maxCredits: 8,
    quantitativeSubjects: [],
    maxQuantitative: 2,
  };
  return { ...f, options };
}
function save(f) {
  const draft = recommendCourses(f.plan, f.options);
  assert.deepEqual(
    draft.bundle.map((c) => c.key),
    [a],
  );
  return applyRecommendationBundle(
    f.plan,
    draft.bundle,
    term,
    randomUUID,
    f.options,
  );
}
test("a six-credit graduate draft is not a three-credit undergraduate prerequisite or spare capacity", () => {
  const plan = save(graduate());
  const row = plan.semesters.flatMap((s) => s.courses)[0];
  assert.deepEqual(row.catalogPlacement, {
    term,
    campus: "COL",
    career: "GRAD",
    hours: 6,
  });
  assert.equal(placedCatalogEvidence(plan).size, 1);
  const u = fixture(
    { children: [a, b] },
    { [b]: { credits: 4 }, options: { count: 1, limit: 7 } },
  );
  u.plan = plan;
  const rejected = solveReference(u);
  assert.ok(rejected.gaps.some((g) => g.kind === "load_conflict"));
  assert.ok(!rejected.picks.some((p) => p.code === b));
  assert.ok(!rejected.matches.some((p) => p.code === a));
  const second = projectReference(plan, u.tree);
  const target = second.requirements.findLast((r) =>
    r.alternatives.some((c) => c.subject === "CSE" && c.number === "1223"),
  );
  assert.throws(
    () =>
      assignRequirement(
        second,
        target.id,
        { subject: "CSE", number: "1223" },
        term,
        3,
        randomUUID,
        "COL",
      ),
    /career|placement/i,
  );
  assert.equal(plan.semesters.flatMap((s) => s.courses)[0].credits, 6);
  const changed = setSemesterCampus(plan, term, "MNS");
  assert.equal(placedCatalogEvidence(changed).size, 0);
  assert.equal(changed.semesters.flatMap((s) => s.courses)[0].credits, null);
});
test("moving a manually queued course rechecks units and retains student-plan source values", () => {
  for (const imported of [true, false]) {
    const f = graduate();
    if (imported) {
      record(f, a, "planned", "Autumn2027", 9, { documentId: "source" });
      f.plan.documents.push({
        id: "source",
        source: "student-plan",
        pdfOrigin: "export",
        catalogTerm: null,
        auditMode: "unknown",
      });
    } else
      f.plan = addPlanningCourse(
        f.plan,
        { subject: "CSE", number: "1223" },
        "Autumn2027",
        randomUUID,
      );
    // A manual preview must carry the chosen catalog level too.
    f.options = {
      ...f.options,
      source: undefined,
      programId: "",
      manualCatalog: {
        campus: "COL",
        career: "GRAD",
        subjects: [{ code: "CSE", title: "Computing" }],
      },
      catalogCredits: { [a]: { min: 6, max: 6, description: "Introduction." } },
    };
    const source = JSON.stringify(f.plan);
    const plan = save(f);
    assert.equal(JSON.stringify(f.plan), source);
    const courses = plan.semesters.flatMap((s) => s.courses);
    assert.equal(courses.length, 1);
    assert.deepEqual(courses[0].catalogPlacement, {
      term,
      campus: "COL",
      career: "GRAD",
      hours: 6,
    });
    assert.equal(courses[0].credits, imported ? 9 : 6);
    assert.equal(placedCatalogEvidence(plan).size, 1);
    const conflict = recommendCourses(plan, {
      ...f.options,
      manualCatalog: { ...f.options.manualCatalog, career: "UGRD" },
      catalogCredits: { [a]: { min: 3, max: 3, description: "Introduction." } },
    });
    assert.ok(conflict.blockedByExisting);
    assert.equal(conflict.unresolvedExisting, 1);
  }
});
test("a reference preview leaves existing records untouched when it cannot assign a valid placement", () => {
  const f = graduate();
  const choices = recommendCourses(f.plan, f.options).bundle;
  assert.equal(choices.length, 1);
  f.catalog.offerings.forEach((c) => (c.career = "Undergraduate"));
  assert.throws(() =>
    applyRecommendationBundle(f.plan, choices, term, randomUUID, f.options),
  );
  assert.equal(f.plan.semesters.length, 0);
});
