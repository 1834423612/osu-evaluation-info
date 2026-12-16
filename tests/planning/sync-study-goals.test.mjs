import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record } from "./reference-fixtures.mjs";
import {
  emptyPlan,
  planSchema,
  serializePlan,
} from "../../src/lib/planning/model.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import {
  createScenario,
  scenarioPlan,
} from "../../src/lib/planning/scenarios.ts";
import {
  domainConflictDifferences,
  planConflicts,
} from "../../src/lib/planning/sync-selection.ts";
import { reconcilePlans } from "../../src/lib/planning/reconcile.ts";
import {
  editedStudyGoal,
  existingStudyRequest,
} from "../../src/lib/planning/study-settings.ts";

function sample() {
  const { tree } = fixture("TEST 1101");
  Object.assign(tree.program, {
    category: "major",
    college: "Test",
    degree: "Bachelor of Science",
    career: "UGRD",
    campuses: ["MNS", "COL"],
  });
  const p = projectReference(emptyPlan(), tree);
  p.programs[0].studyGoal = {
    entry: "1268",
    start: "1272",
    graduation: "1302",
    campus: "MNS",
    move: "1282",
    campusApproved: false,
    regional: [],
    regionalFrom: "",
    summer: false,
    education: "new",
    admission: "pending",
    tracks: {},
    language: "",
    theme: "",
    connection: false,
    recentEarthScience: false,
    civicExempt: false,
    complete: true,
    forecast: true,
    honors: false,
    limit: 18,
    target: 121,
  };
  return { tree, base: planSchema.parse(p) };
}
const goal = (p) => p.programs[0].studyGoal;
const clone = (x) => structuredClone(x);
const reload = (x) => planSchema.parse(JSON.parse(serializePlan(x)));

for (const nested of [false, true])
  test(
    "a campus approval cannot migrate to a different move date, nested=" +
      nested,
    () => {
      const p = sample().base;
      const base = nested
        ? createScenario(emptyPlan(), "Variant", "variant", p)
        : p;
      const current = (x) => goal(nested ? x.scenarios[0].plan : x);
      const local = clone(base),
        cloud = clone(base);
      current(local).move = "1278";
      current(cloud).campusApproved = true;
      assert.deepEqual(planConflicts(base, local, cloud), [
        "plan" + (nested ? ".scenarios[].plan" : "") + ".programs[].studyGoal",
      ]);
      assert.deepEqual(
        current(reload(reconcilePlans(base, local, cloud))),
        current(local),
      );
      assert.deepEqual(
        current(reload(reconcilePlans(base, cloud, local))),
        current(cloud),
      );
      assert.equal(
        domainConflictDifferences(base, local, cloud, "calendars").length,
        0,
      );
      assert.equal(
        domainConflictDifferences(base, local, cloud, "planning").length,
        1,
      );
    },
  );
test("independent changes on an approved goal and a separate semester survive", () => {
  const { base } = sample(),
    l = clone(base),
    r = clone(base);
  goal(r).campusApproved = true;
  record({ plan: l }, "TEST 1101", "planned", "Spring2027");
  assert.deepEqual(planConflicts(base, l, r), []);
  const merged = reload(reconcilePlans(base, l, r));
  assert.deepEqual(goal(merged), goal(r));
  assert.equal(merged.semesters.length, 1);
});
test("concurrent edits at two campuses in one period remain in their own buckets", () => {
  const { base } = sample();
  for (const [i, campus] of ["MNS", "COL"].entries()) {
    record({ plan: base }, "TEST " + (1111 + i), "completed", "Autumn2026");
    Object.assign(base.semesters[i], { campus, creditOrigin: "institutional" });
  }
  const left = clone(base),
    right = clone(base);
  left.semesters[0].courses[0].title = "Introduction";
  right.semesters[1].courses[0].title = "Next class";
  assert.deepEqual(planConflicts(base, left, right), []);
  const result = reload(reconcilePlans(base, left, right));
  assert.deepEqual(
    result.semesters.map((s) => [s.campus, s.courses.map((c) => c.title)]),
    [
      ["MNS", ["Introduction"]],
      ["COL", ["Next class"]],
    ],
  );
});
for (const action of ["move", "delete", "edit"])
  test(
    "a concurrent campus move and " +
      action +
      " cannot duplicate or resurrect a course",
    () => {
      const { base } = sample();
      record({ plan: base }, "TEST 1101", "planned", "Spring2027");
      base.semesters[0].campus = "MNS";
      const a = clone(base),
        b = clone(base);
      a.semesters[0].campus = "COL";
      if (action === "move") b.semesters[0].campus = "NWK";
      if (action === "delete") b.semesters = [];
      if (action === "edit") b.semesters[0].courses[0].title = "Cloud";
      assert.ok(planConflicts(base, a, b).length);
      const brief = (p) =>
        p.semesters.flatMap((s) =>
          s.courses.map((c) => [s.campus, c.id, c.title]),
        );
      assert.deepEqual(brief(reload(reconcilePlans(base, a, b))), brief(a));
      assert.deepEqual(brief(reload(reconcilePlans(base, b, a))), brief(b));
    },
  );
test("first sync asks which matching version to open and keeps the alternate independently editable", () => {
  const { tree, base: l } = sample(),
    r = clone(l);
  goal(r).limit = 16;
  record({ plan: r }, "TEST 1101", "planned", "Spring2027");
  r.semesters[0].campus = "MNS";
  const before = JSON.stringify([l, r]);
  assert.equal(domainConflictDifferences(null, l, r, "planning").length, 1);
  assert.deepEqual(domainConflictDifferences(null, l, r, "calendars"), []);
  assert.equal(planConflicts(null, l, r).length, 1);
  for (const [primary, second] of [
    [l, r],
    [r, l],
  ]) {
    const p = reload(reconcilePlans(null, primary, second));
    assert.equal(p.programs.length, 1);
    assert.equal(p.scenarios.length, 1);
    const other = scenarioPlan(p, p.scenarios[0].id);
    for (const [plan, original] of [
      [p, primary],
      [other, second],
    ]) {
      assert.deepEqual(goal(plan), goal(original));
      assert.deepEqual(plan.semesters, original.semesters);
      const request = existingStudyRequest(plan, tree, new Date(2026, 11, 15));
      assert.ok(
        editedStudyGoal(
          plan,
          tree,
          { ...request.options, limit: 15 },
          request.form.campus,
        ),
      );
    }
  }
  assert.equal(JSON.stringify([l, r]), before);
});
test("initial sync does not copy the whole active plan for calendar-only differences", () => {
  const { base } = sample(),
    cloud = clone(base);
  cloud.schedule.officialCalendarPresentation = {
    mode: "original",
    locale: "zh",
  };
  const merged = reload(reconcilePlans(null, base, cloud));
  assert.equal(merged.programs.length, 1);
  assert.equal(merged.scenarios?.length ?? 0, 0);
  assert.deepEqual(
    merged.schedule.officialCalendarPresentation,
    cloud.schedule.officialCalendarPresentation,
  );
  assert.equal(
    domainConflictDifferences(null, base, cloud, "planning").length,
    0,
  );
});
