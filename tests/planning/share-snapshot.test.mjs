import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import {
  addPlanningCourse,
  boardCourses,
} from "../../src/lib/planning/workspace.ts";
import {
  placeCourse,
  setSemesterCampus,
} from "../../src/lib/planning/schedule.ts";
import {
  copyPlanShare,
  planShareSnapshot,
  planShareSchema,
} from "../../src/lib/planning/share-snapshot.ts";
import { scenarioPlan } from "../../src/lib/planning/scenarios.ts";
import { reconcilePlans } from "../../src/lib/planning/reconcile.ts";

let n = 0;
const id = () => "id-" + ++n;
const term = "Spring2027",
  later = "Autumn2027";
function example() {
  const p = addPlanningCourse(
    emptyPlan(),
    { subject: "CSE", number: "1223" },
    term,
    id,
  );
  const c = p.semesters[0].courses[0];
  c.title = "Private grade: A";
  c.section = "0001";
  c.credits = 9;
  c.catalogPlacement = { term, campus: "COL", career: "UGRD", hours: 3 };
  p.documents[0].source = "student-plan";
  return p;
}
const share = (p, t = term) =>
  planShareSnapshot(planSchema.parse(p), "Course list", [t]).semesters[0];

test("share credits require a current placement after moves, campus edits and merges", () => {
  const p = example();
  const c = p.semesters[0].courses[0];
  const original = structuredClone(p);
  assert.equal(share(p).courses[0].credits, 3);
  assert.doesNotMatch(JSON.stringify(share(p)), /Private grade|0001|UGRD/);
  const moved = placeCourse(p, c.id, later);
  assert.equal(
    moved.semesters[0].courses[0].credits,
    9,
    "source stays private",
  );
  assert.equal(share(moved, later).courses[0].credits, null);
  assert.equal(
    share(setSemesterCampus(p, term, "MNS")).courses[0].credits,
    null,
  );
  moved.semesters[0].courses[0].catalogPlacement = c.catalogPlacement;
  assert.equal(share(moved, later).courses[0].credits, null);
  const base = structuredClone(p);
  delete base.semesters[0].courses[0].catalogPlacement;
  const remote = setSemesterCampus(base, term, "MNS");
  const merged = reconcilePlans(base, p, remote);
  assert.equal(share(merged).campus, "MNS");
  assert.equal(share(merged).courses[0].credits, null);
  assert.deepEqual(p, original);
});
test("inactive, uncertain and unselected rows do not become proposed courses", () => {
  const p = example();
  const rows = p.semesters[0].courses;
  for (const [idx, fields] of [
    { status: "failed" },
    { status: "withdrawn" },
    { status: "dropped" },
    { status: "unknown" },
    { userStatus: "withdrawn-w" },
    { userStatus: "dropped-no-w" },
    { evidenceRole: "unknown" },
    { evidenceRole: "option" },
    { status: "completed" },
    { status: "in-progress" },
  ].entries())
    rows.push({ ...rows[0], ...fields, id: id(), number: String(2000 + idx) });
  p.schedule.groups = [
    {
      id: id(),
      kind: "alternatives",
      term,
      courseIds: [rows[0].id, rows[9].id],
      selectedCourseId: null,
    },
  ];
  const snapshot = share(p);
  assert.deepEqual(
    snapshot.courses.map((c) => c.number),
    ["2009"],
  );
  assert.equal(snapshot.courses[0].credits, null);
  assert.doesNotMatch(
    JSON.stringify(snapshot),
    /Private|grade|status|userStatus|document|courseId|id-\d|section/,
  );
  p.schedule.groups[0].selectedCourseId = rows[0].id;
  assert.deepEqual(
    share(p).courses.map((c) => c.number),
    ["1223", "2009"],
  );
});
test("selective copies keep explicit section choices and slots without importing enrollment records or hours", () => {
  const p = example();
  p.schedule.sectionChoices = { [term]: { "CSE 1223": ["21232", "22345"] } };
  p.semesters[0].courses.push({
    id: id(),
    kind: "placeholder",
    title: "Private grade: C",
    status: "planned",
    subject: null,
    number: null,
    credits: 5,
    page: null,
  });
  const s = planShareSnapshot(p, "Public", [term]);
  assert.doesNotMatch(JSON.stringify(s), /Private grade/);
  const c = s.semesters[0].courses[0];
  Object.assign(c, {
    status: "completed",
    grade: "F",
    userStatus: "registered",
    page: 13,
    catalogPlacement: { term, campus: "COL", hours: 7 },
    credits: 7,
  });
  assert.doesNotMatch(
    JSON.stringify(planShareSchema.parse(s)),
    /status|grade|registered|catalogPlacement|page/,
  );
  const next = scenarioPlan(copyPlanShare(emptyPlan(), s, "copy", id), "copy");
  assert.equal(boardCourses(next).length, 2);
  const copied = boardCourses(next).find(
    (row) => row.course.kind === "course",
  ).course;
  assert.equal(copied.credits, null);
  assert.equal(copied.catalogPlacement, undefined);
  assert.equal(copied.status, "planned");
  assert.deepEqual(next.schedule.sectionChoices, p.schedule.sectionChoices);
});
