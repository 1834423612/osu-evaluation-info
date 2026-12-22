import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyPlan,
  planSchema,
  serializePlan,
  planUploadSchema,
} from "../../src/lib/planning/model.ts";
import {
  addPlanningCourse,
  boardCourses,
} from "../../src/lib/planning/workspace.ts";
import { readPlanBackup } from "../../src/lib/planning/backup.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import {
  createScenario,
  editScenario,
  scenarioPlan,
} from "../../src/lib/planning/scenarios.ts";
import { setCourseResults } from "../../src/lib/planning/record-results.ts";
import { mergeSnapshots } from "../../src/lib/planning/snapshots.ts";
import { calculateGpa } from "../../src/lib/gpa/calculation.ts";
import {
  boardTerms,
  removeAcademicYear,
  restoreAcademicYear,
  addAcademicYear,
  yearPreview,
} from "../../src/lib/planning/year-management.ts";
const now = new Date(2026, 9, 21);
test("a full plan retains the recovery entry if a semester cannot fit", () => {
  const plan = emptyPlan();
  plan.schedule.terms = Array.from(
    { length: 24 },
    (_, i) => "Autumn" + (2033 + i),
  );
  plan.schedule.removedYears = { 2025: ["Summer2026"] };
  const full = restoreAcademicYear(plan, 2025);
  assert.equal(full, plan);
  assert.deepEqual(full.schedule.removedYears[2025], ["Summer2026"]);
  const back = restoreAcademicYear(removeAcademicYear(plan, 2033), 2025);
  assert.equal(back.schedule.terms.length, 24);
  assert.ok(back.schedule.terms.includes("Summer2026"));
  assert.deepEqual(back.schedule.removedYears, { 2033: ["Autumn2033"] });
});
const terms = (p) => boardTerms(p, boardCourses(p), now);
const au = "Autumn2025",
  sp = "Spring2026",
  su = "Summer2026";
let n = 0;
const id = () => "manual-" + ++n;
const add = (p, no, term) =>
  addPlanningCourse(p, { subject: "CSE", number: no }, term, id);
const restored = (p) => planSchema.parse(JSON.parse(serializePlan(p)));

test("remove a generated empty year, free its explicit summer and keep adjacent terms and restore after reload", () => {
  const plan = emptyPlan();
  plan.schedule.terms = [
    "Autumn2028",
    "Spring2029",
    "Summer2029",
    "Summer2028",
  ];
  plan.schedule.campuses = { Autumn2028: "NWK", Summer2028: "COL" };
  const result = restored(removeAcademicYear(plan, 2028));
  assert.deepEqual(result.schedule.terms, ["Summer2028"]);
  assert.ok(!terms(result).includes("Spring2029"));
  assert.ok(terms(result).includes("Summer2028"));
  assert.ok(terms(result).includes("Autumn2029"));
  const back = restoreAcademicYear(result, 2028);
  assert.deepEqual(terms(back), terms(plan));
  assert.deepEqual(back.schedule.campuses, plan.schedule.campuses);
  assert.equal(
    restored(addAcademicYear(result, 2028)).schedule.removedYears,
    undefined,
  );
  assert.ok(!terms(mergeSnapshots(result, emptyPlan())).includes("Autumn2028"));
});

test("a year with an imported completion can be removed without losing grades, registration or other semesters", async () => {
  const imported = parsePlanLines(
    [
      "Student Plan",
      "Autumn 2025",
      "MATH 1151 Calculus 5h A",
      "Spring 2026",
      "HISTORY 1151 History 3h Registered",
    ].map((text) => ({ text, page: 1 })),
    "student-plan",
  ).plan;
  const plan = add(imported, "2221", "Autumn2026");
  const original = structuredClone(plan);
  const result = removeAcademicYear(plan, 2025);
  assert.ok(!terms(result).includes(au));
  assert.ok(!terms(result).includes(sp));
  assert.ok(terms(result).includes("Autumn2026"));
  assert.deepEqual(result.semesters, plan.semesters);
  assert.deepEqual(calculateGpa(result), calculateGpa(plan));
  assert.deepEqual(plan, original);
  const raw = serializePlan(result);
  const backup = await readPlanBackup(
    { size: raw.length, text: async () => raw },
    new AbortController().signal,
  );
  assert.deepEqual(backup, restored(result));
  assert.deepEqual(terms(restoreAcademicYear(backup, 2025)), terms(plan));
});

test("moving drafts affects only explicitly selected self-added rows and rechecks newer grade changes", () => {
  let plan = add(
    add(add(add(emptyPlan(), "1111", au), "1112", sp), "1113", su),
    "1114",
    au,
  );
  const find = (num) =>
    plan.semesters.flatMap((s) => s.courses).find((v) => v.number === num);
  find("1112").userStatus = "registered";
  plan = setCourseResults(plan, su, [
    { id: find("1113").id, grade: "B", hours: 3 },
  ]);
  const preview = yearPreview(plan, 2025);
  assert.equal(preview.drafts.length, 2);
  const draftIds = preview.drafts.map((r) => r.course.id);
  const untouched = removeAcademicYear(plan, 2025);
  assert.equal(
    boardCourses(untouched).filter((r) => r.term === "unassigned").length,
    0,
  );
  plan = setCourseResults(plan, au, [
    { id: find("1114").id, grade: "A", hours: 3 },
  ]);
  const result = restored(removeAcademicYear(plan, 2025, draftIds));
  const by = (num) =>
    boardCourses(result).find((r) => r.course.number === num).term;
  assert.equal(by("1111"), "unassigned");
  assert.equal(by("1112"), sp);
  assert.equal(by("1113"), su);
  assert.equal(by("1114"), au);
  assert.equal(calculateGpa(result).total.gpa, 3.5);
  assert.ok(terms(add(result, "3221", au)).includes(au));
});

test("v6 backups migrate while stale writers cannot erase a removal in an independent scenario", () => {
  const legacy = createScenario(emptyPlan(), "Second", "alt");
  legacy.schemaVersion = 6;
  legacy.scenarios[0].plan.schemaVersion = 6;
  assert.equal(planUploadSchema.safeParse(legacy).success, false);
  const old = planSchema.parse(legacy);
  const updated = restored(
    editScenario(old, "alt", (p) => removeAcademicYear(p, 2028)),
  );
  assert.ok(terms(updated).includes("Autumn2028"));
  assert.ok(!terms(scenarioPlan(updated, "alt")).includes("Autumn2028"));
  assert.deepEqual(planUploadSchema.parse(updated), updated);
  assert.equal(
    planSchema.safeParse({
      ...old,
      schedule: { ...old.schedule, removedYears: { 2028: ["Autumn2029"] } },
    }).success,
    false,
  );
});
