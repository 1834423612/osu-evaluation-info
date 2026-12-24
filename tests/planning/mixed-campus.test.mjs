import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./reference-fixtures.mjs";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import {
  addPlanningCourse,
  boardCourses,
} from "../../src/lib/planning/workspace.ts";
import {
  courseCampus,
  placedCatalogEvidence,
  placeCourse,
  setSemesterCampus,
} from "../../src/lib/planning/schedule.ts";
import {
  assignRequirement,
  refreshAssignment,
  requirementCoverage,
} from "../../src/lib/planning/groups.ts";
import * as catalog from "../../src/lib/planning/course-catalog.ts";
import {
  planShareSchema,
  planShareSnapshot,
  copyPlanShare,
} from "../../src/lib/planning/share-snapshot.ts";
import { scenarioPlan } from "../../src/lib/planning/scenarios.ts";
import {
  calendarFromSimulation,
  semesterFingerprint,
} from "../../src/lib/calendar/schedules.ts";

const term = "Spring2027",
  later = "Autumn2027";
const code = { subject: "CSE", number: "1223" };
const secondary = { term, campus: "MNS", homeCampus: "COL" };
const proof = { ...secondary, career: "UGRD", hours: 3 };
let sequence = 0;
const id = () => "mixed-" + ++sequence;

function sample() {
  const input = fixture({ children: ["CSE 1223"] });
  input.tree.program.campuses = ["COL", "MNS"];
  let plan = projectReference(input.plan, input.tree);
  plan = addPlanningCourse(plan, code, term, id);
  plan = addPlanningCourse(plan, { subject: "MATH", number: "1151" }, term, id);
  plan.schedule.campuses = { [term]: "COL" };
  plan.schedule.sectionChoices = {
    [term]: { "CSE 1223": ["1001"], "MATH 1151": ["2001"] },
  };
  const course = plan.semesters[0].courses[0];
  course.catalogPlacement = { ...proof };
  course.credits = 3;
  return { plan, course, rule: plan.requirements[1].id };
}

test("a retained regional course uses its own campus without changing the semester or leaking the plan", () => {
  const { plan, rule } = sample();
  const query = catalog.assignmentLookup(plan, rule, code, later);
  assert.deepEqual(query, {
    ...code,
    campus: "MNS",
    homeCampus: "COL",
    term: "1272",
    career: "UGRD",
    campuses: ["COL", "MNS"],
  });
  assert.equal(
    catalog.catalogDetailUrl(query),
    "/api/catalog/course?subject=CSE&catalog=1223&term=1272&campus=mns",
  );
  const changed = setSemesterCampus(plan, term, "MNS");
  assert.equal(
    catalog.assignmentLookup(changed, rule, code, later).homeCampus,
    undefined,
  );
});

test("linking a Columbus visit retains its campus and cannot turn a draft into credit", () => {
  const { plan, course, rule } = sample();
  plan.schedule.campuses[term] = "MNS";
  delete course.catalogPlacement;
  course.credits = null;
  course.draftCampus = { term, homeCampus: "MNS", campus: "COL" };
  course.studySuggestion = { kind: "season", term, observedTerm: "1262" };
  const linked = assignRequirement(plan, rule, code, later, 3, id, "COL");
  const c = linked.semesters[0].courses[0];
  assert.equal(courseCampus(linked, c, term), "COL");
  assert.equal(c.credits, null);
  assert.equal(placedCatalogEvidence(linked).size, 0);
  assert.throws(
    () =>
      refreshAssignment(linked, c.id, {
        term,
        campus: "COL",
        hours: 3,
        career: "UGRD",
      }),
    /placement_changed/,
  );
  const snapshot = planShareSnapshot(linked, "Example", [term]);
  const copy = scenarioPlan(
    copyPlanShare(emptyPlan(), snapshot, "copy", id),
    "copy",
  );
  const draft = boardCourses(copy)[0].course;
  assert.equal(courseCampus(copy, draft, term), "COL");
  assert.equal(draft.credits, null);
  assert.equal(placedCatalogEvidence(copy).size, 0);
});

test("assignment and rechecking retain the selected campus and enforce campus and career eligibility", () => {
  const { plan, course, rule } = sample();
  const linked = assignRequirement(plan, rule, code, later, 3, id, "MNS");
  assert.deepEqual(placedCatalogEvidence(linked).get(course.id), proof);
  assert.equal(requirementCoverage(linked, rule).credits, 3);
  const read = { term, campus: "MNS", career: "UGRD", hours: 4 };
  const checked = refreshAssignment(linked, course.id, read);
  assert.deepEqual(placedCatalogEvidence(checked).get(course.id), {
    ...proof,
    hours: 4,
  });
  assert.equal(requirementCoverage(checked, rule).credits, 4);
  assert.equal(checked.schedule.campuses[term], "COL");
  assert.throws(
    () => refreshAssignment(linked, course.id, { ...read, campus: "COL" }),
    /placement_changed/,
  );
  assert.throws(
    () => refreshAssignment(linked, course.id, { ...read, career: "GRAD" }),
    /placement_changed/,
  );
  const changed = setSemesterCampus(linked, term, "MNS");
  assert.throws(
    () => refreshAssignment(changed, course.id, proof),
    /placement_changed/,
  );
  linked.programs[0].reference.campuses = ["COL"];
  assert.throws(
    () => refreshAssignment(linked, course.id, read),
    /placement_changed/,
  );
  assert.equal(requirementCoverage(linked, rule).credits, 0);
  assert.equal(course.credits, 3);
});

test("shared plans keep a selected campus and sections but copies never receive the sender's evidence", () => {
  const { plan, course, rule } = sample();
  course.userStatus = "registered";
  const snapshot = planShareSnapshot(plan, "Mixed", [term]);
  const semester = snapshot.semesters[0];
  assert.equal(semester.campus, "COL");
  assert.equal(semester.courses[0].campus, "MNS");
  assert.equal(semester.courses[0].credits, 3);
  assert.equal(semester.courses[1].campus, undefined);
  assert.doesNotMatch(
    JSON.stringify(snapshot),
    /mixed-|registered|UGRD|homeCampus|catalogPlacement|draftCampus/,
  );
  const copy = scenarioPlan(
    copyPlanShare(emptyPlan(), snapshot, "copy", id),
    "copy",
  );
  const draft = boardCourses(copy)[0].course;
  assert.equal(courseCampus(copy, draft, term), "MNS");
  assert.equal(draft.credits, null);
  assert.equal(draft.catalogPlacement, undefined);
  assert.equal(placedCatalogEvidence(copy).size, 0);
  assert.deepEqual(copy.schedule.sectionChoices, plan.schedule.sectionChoices);
  assert.equal(catalog.assignmentLookup(copy, rule, code, later).campus, "MNS");
  const reshared = planShareSnapshot(copy, "Copy", [term]).semesters[0]
    .courses[0];
  assert.equal(reshared.campus, "MNS");
  assert.equal(reshared.credits, null);
  assert.equal(
    boardCourses(setSemesterCampus(copy, term, "LMA"))[0].course.draftCampus,
    undefined,
  );
  assert.equal(
    boardCourses(placeCourse(copy, draft.id, later))[0].course.draftCampus,
    undefined,
  );
});

test("legacy and mismatched campus markers cannot unlock regional hours or unsupported sharing combinations", () => {
  const { plan, course } = sample();
  delete course.catalogPlacement.homeCampus;
  course.draftCampus = { ...secondary };
  assert.equal(placedCatalogEvidence(plan).size, 0);
  assert.equal(
    planShareSnapshot(plan, "Old", [term]).semesters[0].courses[0].credits,
    null,
  );
  delete course.draftCampus;
  assert.equal(courseCampus(plan, course, term), "COL");
  const snapshot = planShareSnapshot(plan, "Old", [term]);
  assert.equal(planShareSchema.safeParse(snapshot).success, true);
  assert.equal(snapshot.semesters[0].courses[0].campus, undefined);
  snapshot.semesters[0].courses[0].campus = "MNS";
  snapshot.semesters[0].campus = "LMA";
  assert.equal(planShareSchema.safeParse(snapshot).success, false);
  const stale = sample();
  stale.plan.schedule.campuses[term] = "MNS";
  assert.equal(placedCatalogEvidence(planSchema.parse(stale.plan)).size, 0);
});

test("moving a mixed course clears its old section choice without clearing another course", () => {
  const { plan, course } = sample();
  const moved = placeCourse(plan, course.id, later);
  assert.deepEqual(moved.schedule.sectionChoices[term], {
    "MATH 1151": ["2001"],
  });
  assert.equal(placedCatalogEvidence(moved).size, 0);
  assert.deepEqual(
    placeCourse(plan, course.id, term).schedule.sectionChoices,
    plan.schedule.sectionChoices,
  );
});

test("simulation queries include the campus of each active course and skip non-semester buckets", () => {
  const { plan } = sample();
  const extra = {
    ...plan.semesters[0].courses[1],
    id: id(),
    number: "2200",
    status: "withdrawn",
  };
  plan.semesters[0].courses.push(extra);
  assert.deepEqual(catalog.semesterCourseLookups(plan, term), [
    { ...code, term: "1272", campus: "MNS" },
    { subject: "MATH", number: "1151", term: "1272", campus: "COL" },
  ]);
  assert.deepEqual(catalog.semesterCourseLookups(plan, "credit"), []);
  assert.deepEqual(catalog.semesterCourseLookups(plan, "unassigned"), []);
});

test("a wrong-campus course or section cannot populate the selected campus card", async () => {
  for (const [campusCode, sectionCampus] of [
    ["COL", "COL"],
    ["MNS", "COL"],
  ]) {
    const reader = catalog.createPlanningCatalog(async () =>
      Response.json({
        course: {
          subject: "CSE",
          catalogNumber: "1223",
          creditsMin: 3,
          creditsMax: 3,
          termCode: "1272",
          campusCode,
          sections: [{ campusCode: sectionCampus, termCode: "1272" }],
        },
      }),
    );
    await assert.rejects(
      reader.read(
        { ...code, campus: "MNS", term: "1272" },
        new AbortController().signal,
      ),
    );
  }
});

test("a secondary campus changes the calendar fingerprint and labels the affected event only", () => {
  const { plan, course } = sample();
  const choice = {
    key: "CSE 1223",
    sections: [
      {
        classNumber: "1001",
        section: "001",
        component: "Lecture",
        campusCode: "MNS",
        instructionMode: "In Person",
        session: "1",
        meetings: [
          {
            days: [0],
            startTime: "09:00",
            endTime: "10:00",
            startDate: "2027-01-11",
            endDate: "2027-01-11",
          },
        ],
      },
    ],
  };
  const calendar = calendarFromSimulation(plan, term, [choice], [], "example");
  assert.equal(calendar.campus, "COL");
  assert.match(calendar.events[0].description, /MNS/);
  const legacy = JSON.stringify([
    "COL",
    boardCourses(plan).map(({ course: c }) => [
      c.id,
      c.subject,
      c.number,
      c.status,
      c.section,
    ]),
  ]);
  delete course.catalogPlacement;
  assert.equal(semesterFingerprint(plan, term), legacy);
  assert.notEqual(calendar.fingerprint, semesterFingerprint(plan, term));
  assert.throws(
    () => calendarFromSimulation(plan, term, [choice], [], "stale"),
    /placement_changed/,
  );
});
