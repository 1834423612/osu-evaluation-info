import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import {
  timetableSource,
  timetablePath,
  semesterPlanPath,
  saveScopedSections,
} from "../../src/lib/timetable/source.ts";
import {
  publicTimetable,
  timetableSelection,
  projectTimetable,
  registeredCourses,
  registeredTerms,
  saveTimetableSections,
} from "../../src/lib/calendar/timetable.ts";
const term = "Autumn2026",
  other = "Spring2027",
  code = "MATH 1151",
  id = "draft-a";
const seat = {
  id: "a",
  subject: "MATH",
  number: "1151",
  kind: "course",
  status: "planned",
  credits: null,
  page: null,
};
function plan(registered) {
  const row = { ...seat, ...(registered ? { userStatus: "registered" } : {}) };
  return planSchema.parse({
    ...emptyPlan(),
    semesters: [{ term, campus: "COL", reportedCredits: null, courses: [row] }],
  });
}
function workspace() {
  return createScenario(plan(true), "Separate", id, plan(false));
}
const read = (w, q = "") => timetableSource(w, new URLSearchParams(q));

test("switching plans isolates registrations, query defaults and missing targets", () => {
  const w = workspace();
  assert.equal(read(w).plan, w);
  assert.equal(read(w).canPublish, true);
  assert.equal(read(w, "mode=preview").canPublish, false);
  const target = read(w, "plan=" + id);
  assert.equal(target.preview, true);
  assert.equal(target.term, term);
  assert.equal(target.plan, w.scenarios[0].plan);
  assert.equal(target.canPublish, false);
  const registered = read(w, "plan=" + id + "&mode=registered");
  assert.equal(registered.canPublish, false);
  assert.deepEqual(registered.terms, []);
  for (const query of ["plan=deleted", "plan=draft-a&plan=draft-b", "plan="]) {
    assert.equal(read(w, query).plan, undefined);
    assert.equal(read(w, query).canPublish, false);
  }
  assert.equal(timetablePath(null, term), "/timetable?term=" + term);
  assert.equal(
    semesterPlanPath(id, term),
    "/planning?plan=" + id + "&term=" + term,
  );
});
test("changing or clearing a scenario section never overwrites concurrent main-plan edits", () => {
  const before = workspace();
  const source = read(before, "plan=" + id);
  const selection = timetableSelection(source.plan, term, true);
  const concurrent = saveTimetableSections(
    before,
    term,
    timetableSelection(before, term),
    code,
    "COL",
    ["main"],
  );
  const saved = saveScopedSections(concurrent, source, selection, code, "COL", [
    "extra",
  ]);
  assert.deepEqual(saved.schedule.sectionChoices[term][code], ["main"]);
  assert.deepEqual(
    saved.scenarios[0].plan.schedule.sectionChoices[term][code],
    ["extra"],
  );
  assert.deepEqual(saved.scenarios[0].plan.semesters, source.plan.semesters);
  assert.equal(
    timetableSelection(saved, term),
    timetableSelection(concurrent, term),
  );
  assert.throws(() =>
    saveScopedSections(saved, source, selection, code, "COL", ["stale"]),
  );
  assert.throws(() =>
    saveScopedSections(plan(true), source, selection, code, "COL", ["stale"]),
  );
  assert.throws(() =>
    saveScopedSections(
      saved,
      { ...source, id: "" },
      selection,
      code,
      "COL",
      [],
    ),
  );
  const cleared = saveScopedSections(
    saved,
    source,
    timetableSelection(saved.scenarios[0].plan, term, true),
    code,
    "COL",
    [],
  );
  assert.equal(
    cleared.scenarios[0].plan.schedule.sectionChoices[term][code],
    undefined,
  );
});
test("preview follows the actual placement and chosen option without inheriting a stale campus or credits", () => {
  const draft = plan(false);
  const c = draft.semesters[0].courses[0];
  c.catalogPlacement = {
    term,
    campus: "MNS",
    homeCampus: "COL",
    career: "Undergraduate",
    hours: 5,
  };
  c.credits = 5;
  assert.equal(registeredCourses(draft, term, true)[0].campus, "MNS");
  draft.schedule.placements = [{ courseId: c.id, term: other }];
  assert.deepEqual(registeredTerms(draft, true), [other]);
  const moved = registeredCourses(draft, other, true)[0];
  assert.equal(moved.credits, null);
  assert.equal(moved.campus, "COL");
  draft.schedule.groups = [
    {
      id: "choice",
      kind: "alternatives",
      term,
      courseIds: ["a"],
      selectedCourseId: null,
    },
  ];
  assert.deepEqual(registeredTerms(draft, true), []);
  draft.schedule.groups[0].selectedCourseId = c.id;
  assert.deepEqual(registeredTerms(draft, true), [term]);
  assert.equal(registeredCourses(draft, term, true)[0].credits, 5);
  c.userStatus = "dropped-no-w";
  assert.deepEqual(registeredTerms(draft, true), []);
});
test("the public view cannot use a private plan or an unverified credit amount", () => {
  const data = projectTimetable(workspace(), term, [], []);
  assert.throws(() => publicTimetable({ ...data, independent: true }, false));
  assert.throws(() => publicTimetable({ ...data, preview: true }, true));
  assert.equal(publicTimetable(data, true).courses[0].credits, null);
});

test("credits follow the chosen term, campus and career without promoting variable or conflicting evidence", () => {
  const p = plan(true);
  const row = p.semesters[0].courses[0];
  row.catalogPlacement = {
    term,
    campus: "COL",
    career: "Undergraduate",
    hours: 3,
  };
  const catalog = {
    termCode: "1268",
    campusCode: "COL",
    subject: "MATH",
    catalogNumber: "1151",
    academicCareer: "Graduate",
    creditsMin: 5,
    creditsMax: 5,
    sections: [
      {
        classNumber: "1",
        component: "Lecture",
        section: "0010",
        meetings: [],
        instructors: [],
      },
    ],
  };
  const project = () => projectTimetable(p, term, [catalog], []).courses[0];
  assert.equal(project().credits, 3);
  assert.equal(project().creditSource, "plan");
  delete row.catalogPlacement;
  p.programs = [
    { documentId: "doc", reference: { career: "Undergraduate", programId: 1 } },
  ];
  row.documentId = "doc";
  assert.equal(project().credits, null);
  catalog.academicCareer = "Undergraduate";
  assert.equal(project().credits, 5);
  catalog.campusCode = "MNS";
  assert.equal(project().credits, null);
});
