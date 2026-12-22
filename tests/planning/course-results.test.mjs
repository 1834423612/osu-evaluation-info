import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyPlan,
  planSchema,
  serializePlan,
} from "../../src/lib/planning/model.ts";
import {
  academicRows,
  postedAttempts,
  allocationEvidence,
} from "../../src/lib/planning/academic-evidence.ts";
import {
  effectiveGrade,
  gradeOutcome,
  meetsMinimum,
} from "../../src/lib/planning/final-grades.ts";
import {
  setCourseResults,
  finishTerm,
} from "../../src/lib/planning/record-results.ts";
import {
  boardCourses,
  unassignedVisibility,
  setUnassignedHidden,
  addPlanningCourse,
} from "../../src/lib/planning/workspace.ts";
import {
  placeCourse,
  setSemesterCampus,
} from "../../src/lib/planning/schedule.ts";
import {
  editAlternativeGroup,
  removeCourseGroup,
  toggleAlternative,
} from "../../src/lib/planning/groups.ts";
import {
  mergeSnapshots,
  removeSnapshot,
} from "../../src/lib/planning/snapshots.ts";
import { planShareSnapshot } from "../../src/lib/planning/share-snapshot.ts";
import { recordedHours } from "../../src/lib/planning/reference-profile.ts";
const term = "Autumn2026",
  next = "Spring2027";
let n = 0;
const id = () => "result-" + ++n;
const add = (plan, number = "1223", at = term) =>
  addPlanningCourse(plan, { subject: "CSE", number }, at, id);
function setup() {
  const plan = add(add(emptyPlan()), "2123");
  const [a, b] = plan.semesters[0].courses;
  a.credits = 3;
  a.userStatus = "registered";
  b.credits = 4;
  return { plan, a, b };
}
const mark = (p, c, grade, at = term) =>
  setCourseResults(p, at, [{ id: c.id, grade }]);
function report(plan, c, status, bdpGrade, at = term) {
  const doc = {
    ...plan.documents[0],
    source: "expanded-audit",
    auditMode: "official",
    id: id(),
  };
  return planSchema.parse({
    ...plan,
    documents: [...plan.documents, doc],
    semesters: [
      ...plan.semesters,
      {
        documentId: doc.id,
        term: null,
        reportedCredits: null,
        creditOrigin: "institutional",
        courses: [
          {
            ...c,
            term: at,
            id: id(),
            userStatus: undefined,
            documentId: doc.id,
            status,
            bdpGrade,
          },
        ],
      },
    ],
  });
}
test("one action finishes only actual selected attempts and preserves previous marks and undo", () => {
  const { plan, a, b } = setup();
  for (const extra of [
    { userStatus: "dropped-no-w" },
    { userStatus: "withdrawn-w" },
    { kind: "placeholder" },
    { evidenceRole: "option" },
    { status: "failed" },
    { status: "withdrawn" },
    { status: "unknown" },
    {
      studySuggestion: { term, kind: "season", observedTerm: "1258" },
      credits: null,
    },
  ])
    plan.semesters[0].courses.push({
      ...b,
      id: id(),
      number: String(3200 + n),
      ...extra,
    });
  const p = finishTerm(mark(plan, a, "A-"), term);
  assert.equal(
    p.semesters[0].courses.filter((c) => c.personalResult).length,
    2,
  );
  assert.deepEqual(
    boardCourses(p)
      .slice(0, 2)
      .map((r) => r.course.status),
    ["completed", "completed"],
  );
  assert.equal(effectiveGrade(academicRows(p)[0].course), "A-");
  assert.equal(recordedHours(p, "1272"), 7);
  assert.equal(allocationEvidence(p).get(a.id).status, "completed");
  assert.equal(p.semesters[0].courses[0].status, "planned");
  assert.throws(() => placeCourse(p, a.id, next));
  assert.equal(serializePlan(finishTerm(p, term)), serializePlan(p));
  const undo = setCourseResults(p, term, [
    { id: a.id, clear: true },
    { id: b.id, clear: true },
  ]);
  assert.equal(serializePlan(undo), serializePlan(plan));
  assert.equal(serializePlan(p).includes("A-"), true);
  assert.doesNotMatch(
    JSON.stringify(planShareSnapshot(p, "Spring", [term])),
    /A-|personalResult|bdpGrade/,
  );
});
test("OSU final marks separate finishing, earning credit and meeting a minimum", () => {
  const { plan, a } = setup();
  for (const grade of ["E", "EN", "U", "NP", "UEN", "NEN"]) {
    const failed = mark(plan, a, grade);
    assert.equal(recordedHours(failed, "1272"), 0);
    assert.equal(boardCourses(failed)[0].course.status, "failed");
    assert.equal(allocationEvidence(failed).has(a.id), false);
    assert.equal(
      academicRows(add(failed, "1223", next)).some(
        (r) => r.term === next && r.course.status === "planned",
      ),
      true,
    );
  }
  assert.equal(meetsMinimum("C-", "C"), false);
  assert.equal(meetsMinimum("A-", "B+"), true);
  assert.equal(meetsMinimum("PA", "C"), undefined);
  assert.equal(gradeOutcome("P"), "pending");
  assert.equal(gradeOutcome("PA"), "earned");
  assert.equal(recordedHours(mark(plan, a, "C-"), "1272"), 3);
});
test("a moved course retains the actual semester, campus and verified hours", () => {
  const { plan, a } = setup();
  const p = placeCourse(plan, a.id, next);
  p.semesters[0].courses[0].catalogPlacement = {
    term: next,
    campus: "MNS",
    homeCampus: "COL",
    hours: 2,
  };
  const marked = setSemesterCampus(mark(p, a, "B+", next), next, "NWK");
  const row = academicRows(marked).find((r) => r.course.id === a.id);
  assert.equal(row.term, next);
  assert.equal(row.semester.campus, "MNS");
  assert.equal(
    postedAttempts(marked).get("CSE 1223|" + next + "|completed").hours,
    2,
  );
  assert.equal(recordedHours(marked, "1272"), 0);
  assert.equal(recordedHours(marked, "1278"), 2);
});
test("BDP replaces no personal notes, final evidence wins, stale registrations and other terms cannot overwrite", () => {
  const { plan, a } = setup();
  const p = mark(plan, a, "A-");
  for (const [status, grade, expected, hours] of [
    ["in-progress", undefined, "completed", 3],
    ["completed", "B+", "completed", 3],
    ["failed", "E", "failed", 0],
    ["withdrawn", "W", "withdrawn", 0],
  ]) {
    const withPdf = report(p, a, status, grade);
    const rows = boardCourses(withPdf).filter(
      (r) => r.course.number === a.number,
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].course.status, expected);
    assert.equal(rows[0].course.personalResult.grade, "A-");
    assert.equal(effectiveGrade(rows[0].course), grade ?? "A-");
    assert.equal(recordedHours(withPdf, "1272"), hours);
    assert.equal(
      academicRows(withPdf, undefined, "workload").filter(
        (r) => r.course.number === a.number,
      ).length,
      1,
    );
  }
  const different = boardCourses(report(p, a, "failed", "E", next)).filter(
    (r) => r.course.number === a.number,
  );
  assert.equal(different.length, 2);
  assert.deepEqual(
    different.map((r) => effectiveGrade(r.course)),
    ["A-", "E"],
  );
});

test("hidden Session 2 observations and restore survive a different import order", () => {
  let { plan } = duplicatePlan();
  const ids = [];
  for (const semester of plan.semesters.slice(1)) {
    const row = semester.courses[0];
    ids.push(row.id);
    for (let i = 0; i < 2; i++)
      plan = report(plan, row, "in-progress", undefined, null);
  }
  // Earlier clients only recorded the visible id of each registration.
  for (const c of plan.semesters[0].courses) delete c.session;
  plan.semesters[1].courses[0].userStatus = "registered";
  plan.schedule.hiddenUnassignedIds = ids;
  const inspect = (p) => unassignedVisibility(p, boardCourses(p));
  for (const semesters of [plan.semesters, plan.semesters.toReversed()]) {
    const p = { ...plan, semesters };
    const { visible, hidden } = inspect(p);
    assert.deepEqual(
      visible.map((r) => r.term),
      [term, term],
    );
    assert.equal(hidden.length, 2);
    const restored = setUnassignedHidden(p, hidden[0].course.id, false);
    const reverse = { ...restored, semesters: restored.semesters.toReversed() };
    assert.equal(inspect(reverse).hidden.length, 1);
    assert.equal(inspect(reverse).visible.length, 3);
    assert.deepEqual(restored.semesters, p.semesters);
    const again = setUnassignedHidden(reverse, hidden[0].course.id, true);
    assert.equal(inspect(again).hidden.length, 2);
  }
  for (const patch of [
    { section: "0023" },
    { session: "1" },
    { credits: 3 },
    { repeated: true },
    { bdpGrade: "B" },
  ]) {
    const variant = structuredClone(plan);
    Object.assign(variant.semesters.at(-1).courses[0], patch);
    assert.equal(
      inspect(variant).visible.filter((r) => r.term === "unassigned").length,
      1,
      JSON.stringify(patch),
    );
  }
});

test("multiple sections stay distinct and contradictory final reports never earn credit by import order", () => {
  const { plan, a } = setup();
  a.section = "0001";
  const p = mark(plan, a, "A-");
  const other = report(p, { ...a, section: "0002" }, "completed", "B");
  assert.deepEqual(
    boardCourses(other)
      .filter((r) => r.course.number === a.number)
      .map((r) => [r.course.section, effectiveGrade(r.course)]),
    [
      ["0001", "A-"],
      ["0002", "B"],
    ],
  );
  const first = report(p, a, "completed", "A-");
  const disagree = report(first, a, "failed", "E");
  assert.equal(boardCourses(disagree)[0].result.conflict, true);
  assert.equal(boardCourses(disagree)[0].course.status, "unknown");
  assert.equal(recordedHours(disagree, "1272"), 0);
});
function selectedAlternative() {
  const { plan, a, b } = setup();
  const p = placeCourse(plan, a.id, next);
  const group = {
    id: id(),
    term,
    courseIds: [a.id, b.id],
    kind: "alternatives",
    selectedCourseId: a.id,
  };
  p.schedule.groups = [group];
  return { p: mark(p, a, "A"), a, b, group };
}

test("a completed alternative stays with its actual semester through undo", () => {
  const { p, a } = selectedAlternative();
  assert.equal(boardCourses(p)[0].term, term);
  assert.equal(academicRows(p)[0].term, term);
  assert.equal(recordedHours(p, "1272"), 3);
  const undone = setCourseResults(p, term, [{ id: a.id, clear: true }]);
  assert.equal(boardCourses(undone)[0].term, term);
  assert.equal(recordedHours(undone, "1272"), 0);
});
test("adding a different option cannot displace a completed alternative", () => {
  const { p, b, group, a } = selectedAlternative();
  assert.throws(() => add(p, b.number, next), /group_result/);
  assert.equal(toggleAlternative(p, group.id, b.id), p);
  assert.throws(
    () => editAlternativeGroup(p, group.id, a.id, false),
    /group_result/,
  );
  assert.throws(() => removeCourseGroup(p, group.id), /group_result/);
  assert.equal(recordedHours(p, "1272"), 3);
});
test("a retry must use another semester and a stale finish cannot erase an E", () => {
  const { plan, a } = setup();
  const p = mark(plan, a, "E");
  assert.throws(() => add(p, a.number, term), /result_attempt/);
  assert.throws(
    () => setCourseResults(p, term, [{ id: a.id }]),
    /result_attempt/,
  );
  assert.throws(
    () =>
      setCourseResults(p, term, [{ id: a.id, finishOnly: true, grade: "A" }]),
    /result_attempt/,
  );
  assert.equal(recordedHours(p, "1272"), 0);
  assert.equal(boardCourses(add(p, a.number, next)).length, 3);
});

test("only the selected alternative can finish and a moved estimate does not travel", () => {
  const { plan, a, b } = setup();
  plan.schedule.groups = [
    {
      kind: "alternatives",
      title: "Pick one",
      term: next,
      id: id(),
      courseIds: [a.id, b.id],
      selectedCourseId: b.id,
    },
  ];
  plan.schedule.terms.push(next);
  const p = finishTerm(plan, next);
  assert.equal(boardCourses(p).length, 1);
  assert.equal(boardCourses(p)[0].term, next);
  assert.equal(p.semesters[0].courses[0].personalResult, undefined);
  assert.equal(boardCourses(p)[0].course.credits, null);
  assert.throws(() => setCourseResults(p, term, [{ id: b.id, clear: true }]));
});
test("an undated or unrelated result cannot claim credit and clearing a note does not drop BDP status", () => {
  const { plan, a } = setup();
  const p = mark(plan, a, "C+");
  const noted = report(p, a, "completed", "B+");
  const cleared = setCourseResults(noted, term, [{ id: a.id, clear: true }]);
  assert.equal(boardCourses(cleared)[0].course.bdpGrade, "B+");
  assert.equal(boardCourses(cleared)[0].course.status, "completed");
  assert.equal(recordedHours(cleared, "1272"), 3);
  assert.equal(boardCourses(cleared)[0].course.personalResult, undefined);
  const stale = structuredClone(p);
  stale.semesters[0].courses[0].personalResult.term = next;
  assert.equal(recordedHours(stale, "1272"), 0);
  assert.equal(effectiveGrade(boardCourses(stale)[0].course), undefined);
});

function duplicatePlan() {
  const { plan, a, b } = setup();
  plan.semesters[0].campus = "MNS";
  Object.assign(a, {
    subject: "FDSCTE",
    number: "1140",
    title: "Kitchen Science",
  });
  Object.assign(b, { subject: "KNSFHP", number: "1150.02" });
  for (const c of [a, b])
    Object.assign(c, { section: "0010", session: "2", credits: 2 });
  const withReport = [a, b].reduce(
    (p, c) =>
      report(p, { ...c, section: undefined }, "in-progress", undefined, null),
    plan,
  );
  return { plan: finishTerm(withReport, term), a, b };
}

test("Session 2 audit echoes stay off To arrange after manual completion, including decimal numbers", () => {
  const { plan, a, b } = duplicatePlan();
  const p = setCourseResults(plan, term, [
    { id: a.id, grade: "A" },
    { id: b.id, grade: "A" },
  ]);
  for (const semesters of [p.semesters, p.semesters.toReversed()]) {
    const reordered = { ...p, semesters };
    const before = serializePlan(reordered);
    const rows = boardCourses(reordered);
    assert.deepEqual(
      rows.map((r) => [
        r.term,
        r.course.number,
        r.course.status,
        effectiveGrade(r.course),
      ]),
      [
        [term, a.number, "completed", "A"],
        [term, b.number, "completed", "A"],
      ],
    );
    assert.equal(recordedHours(reordered, "1272"), 4);
    assert.equal(serializePlan(reordered), before);
  }
  const undo = setCourseResults(p, term, [{ id: a.id, clear: true }]);
  assert.equal(
    boardCourses(undo).find((r) => r.course.id === a.id).course.status,
    "in-progress",
  );
  assert.equal(undo.semesters[1].courses[0].status, "in-progress");
});

test("ambiguous unplaced observations, exams, other attempts and grade conflicts stay available for review", () => {
  for (const patch of [
    { section: "0002" },
    { session: "1" },
    { credits: 1 },
    { repeated: true },
    { bdpGrade: "B" },
    { status: "failed" },
    { status: "withdrawn" },
    { userStatus: "registered" },
    { evidenceRole: "unknown" },
    { subject: "MATH" },
  ]) {
    const { plan } = duplicatePlan();
    Object.assign(plan.semesters[1].courses[0], patch);
    assert.ok(
      boardCourses(plan).some((r) => r.term === "unassigned"),
      JSON.stringify(patch),
    );
  }
  const { plan, a } = duplicatePlan();
  for (const change of [
    { campus: "COL" },
    { creditOrigin: "exam" },
    { term: next },
  ]) {
    const variant = structuredClone(plan);
    Object.assign(variant.semesters[1], change);
    assert.equal(
      boardCourses(variant).filter((r) => r.course.number === a.number).length,
      2,
      JSON.stringify(change),
    );
  }
  const retry = report(
    plan,
    { ...a, repeated: true },
    "in-progress",
    undefined,
    next,
  );
  assert.equal(
    boardCourses(retry).filter((r) => r.course.number === a.number).length,
    3,
  );
});

test("hiding an undated record is reversible and never changes source or academic protection", () => {
  const { plan, a } = duplicatePlan();
  const report = plan.semesters[1].courses[0];
  report.section = "0002";
  const before = serializePlan(plan);
  const hidden = planSchema.parse(setUnassignedHidden(plan, report.id, true));
  assert.equal(serializePlan(plan), before);
  assert.deepEqual(hidden.semesters, plan.semesters);
  const view = unassignedVisibility(hidden, boardCourses(hidden));
  assert.deepEqual(
    view.hidden.map((r) => r.course.id),
    [report.id],
  );
  assert.deepEqual(
    view.visible.map((r) => r.term),
    [term, term],
  );
  assert.equal(
    boardCourses(hidden).find((r) => r.course.id === report.id).protectedRecord,
    true,
  );
  assert.throws(() => placeCourse(hidden, report.id, next));
  assert.equal(recordedHours(hidden, "1272"), 4);
  assert.deepEqual(setUnassignedHidden(hidden, a.id, true), hidden);
  const restored = setUnassignedHidden(hidden, report.id, false);
  assert.equal(serializePlan(restored), before);
  const dated = structuredClone(hidden);
  dated.semesters[1].term = next;
  assert.equal(
    unassignedVisibility(dated, boardCourses(dated)).hidden.length,
    0,
  );
});

test("private board visibility follows remapped course ids and expires when their report is removed", () => {
  const { plan } = duplicatePlan();
  const row = plan.semesters[1].courses[0];
  row.session = "1";
  const hidden = setUnassignedHidden(plan, row.id, true);
  const merged = mergeSnapshots(emptyPlan(), hidden);
  const view = unassignedVisibility(merged, boardCourses(merged));
  assert.deepEqual(
    view.hidden.map((r) => r.course.id),
    ["import-1-" + row.id],
  );
  const removed = removeSnapshot(merged, view.hidden[0].source.id);
  assert.equal(removed.schedule.hiddenUnassignedIds?.length ?? 0, 0);
});
