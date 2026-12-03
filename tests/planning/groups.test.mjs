import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import {
  actionableRequirements,
  assignRequirement,
  requirementCoverage,
  createAlternativeGroup,
  moveCourseGroup,
  editAlternativeGroup,
} from "../../src/lib/planning/groups.ts";
import {
  addPlanningCourse,
  assignmentCampus,
  boardCourses,
} from "../../src/lib/planning/workspace.ts";
import { replaceImportedReports } from "../../src/lib/planning/reimport.ts";
import { placeCourse, scheduledTerm } from "../../src/lib/planning/schedule.ts";
let ordinal = 0;
const id = () => "id-" + ++ordinal;
test("alternative membership can change without deleting courses or losing placement", () => {
  let plan = emptyPlan();
  for (const number of ["1100", "1200", "1300"])
    plan = addPlanningCourse(
      plan,
      { subject: "ART", number },
      "Spring2027",
      id,
    );
  const ids = plan.semesters.flatMap((semester) =>
    semester.courses.map((course) => course.id),
  );
  plan = createAlternativeGroup(plan, ids.slice(0, 2), "Spring2027", id);
  const group = plan.schedule.groups[0];
  plan = editAlternativeGroup(plan, group.id, ids[2], true);
  assert.equal(plan.schedule.groups[0].courseIds.length, 3);
  plan.schedule.groups[0].selectedCourseId = ids[0];
  plan = editAlternativeGroup(plan, group.id, ids[0], false);
  assert.equal(
    plan.semesters.flatMap((semester) => semester.courses).length,
    3,
  );
  assert.equal(plan.schedule.groups[0].selectedCourseId, null);
  assert.equal(
    boardCourses(plan).find((row) => row.course.id === ids[0]).term,
    "Spring2027",
  );
});
function fixture() {
  const p = emptyPlan();
  p.documents = [
    {
      id: "d",
      source: "expanded-audit",
      auditMode: "planned",
      catalogTerm: null,
      pdfOrigin: "export",
    },
  ];
  p.programs = [
    {
      id: "p",
      documentId: "d",
      code: "TEST-BA",
      appliedVersion: "AU2022",
      catalogTerm: null,
      declaration: "undeclared",
      remainingCredits: null,
    },
  ];
  p.requirements = [
    {
      id: "r",
      documentId: "d",
      programId: "p",
      parentId: null,
      title: "Natural Science",
      kind: "courses",
      minimumCourses: 2,
      minimumCredits: 6,
      alternatives: [],
      page: 1,
      reportedStatus: "remaining",
    },
  ];
  return p;
}
test("requirement groups retain a placeholder until both course and credit quotas are met", () => {
  let p = assignRequirement(
    fixture(),
    "r",
    { subject: "CHEM", number: "1210" },
    "Spring2027",
    3,
    id,
  );
  assert.equal(requirementCoverage(p, "r").fulfilled, false);
  p = assignRequirement(
    p,
    "r",
    { subject: "PHYSICS", number: "1250" },
    "Autumn2027",
    3,
    id,
  );
  assert.equal(requirementCoverage(p, "r").count, 2);
  assert.equal(requirementCoverage(p, "r").fulfilled, true);
  p = assignRequirement(
    p,
    "r",
    { subject: "PHYSICS", number: "1250" },
    "Autumn2027",
    3,
    id,
  );
  assert.equal(requirementCoverage(p, "r").count, 2);
});
test("alternatives contribute only their selected course to the board and simulation", () => {
  let p = addPlanningCourse(
    emptyPlan(),
    { subject: "ART", number: "2300" },
    "Spring2027",
    id,
  );
  p = addPlanningCourse(
    p,
    { subject: "MUSIC", number: "1101" },
    "Spring2027",
    id,
  );
  p = createAlternativeGroup(
    p,
    p.semesters.flatMap((s) => s.courses.map((c) => c.id)),
    "Spring2027",
    id,
  );
  assert.equal(boardCourses(p).length, 0);
  p.schedule.groups[0].selectedCourseId = p.schedule.groups[0].courseIds[1];
  assert.equal(boardCourses(p)[0].course.subject, "MUSIC");
  p = moveCourseGroup(p, p.schedule.groups[0].id, "Autumn2027");
  assert.equal(boardCourses(p)[0].term, "Autumn2027");
  const selected = p.schedule.groups[0].selectedCourseId;
  const moved = placeCourse(p, selected, "Spring2028");
  assert.equal(moved.schedule.groups[0].term, "Spring2028");
  assert.equal(boardCourses(moved)[0].term, "Spring2028");
  assert.equal(scheduledTerm(moved, selected, null), "Spring2028");
  assert.equal(p.schedule.groups[0].term, "Autumn2027");
  const unassigned = placeCourse(moved, selected, null);
  assert.equal(unassigned.schedule.groups[0].term, null);
  assert.equal(boardCourses(unassigned)[0].term, "unassigned");
  assert.equal(scheduledTerm(unassigned, selected, "Spring2027"), null);
  unassigned.schedule.groups[0].selectedCourseId =
    unassigned.schedule.groups[0].courseIds[0];
  assert.equal(boardCourses(unassigned)[0].term, "unassigned");
  assert.ok(planSchema.safeParse(p).success);
});
test("repeated imports update requirements without multiplying reports or losing local choices", () => {
  let p = assignRequirement(
    fixture(),
    "r",
    { subject: "CHEM", number: "1210" },
    "Spring2027",
    3,
    id,
  );
  for (let i = 0; i < 25; i++) {
    const incoming = fixture();
    incoming.requirements[0].minimumCredits = 7;
    p = replaceImportedReports(p, incoming);
  }
  assert.equal(p.documents.length, 2);
  assert.equal(p.requirements.length, 1);
  assert.equal(p.requirements[0].minimumCredits, 7);
  assert.equal(p.schedule.groups.length, 1);
  assert.equal(requirementCoverage(p, p.requirements[0].id).count, 1);
  assert.equal(boardCourses(p)[0].term, "Spring2027");
  assert.ok(planSchema.safeParse(p).success);
});

test("pending requirements combine duplicate views and retain a choice parent", () => {
  const p = fixture();
  p.requirements[0].kind = "any";
  p.requirements[0].minimumCourses = null;
  p.requirements[0].minimumCredits = null;
  p.requirements.push({
    ...p.requirements[0],
    id: "child",
    parentId: "r",
    title: "Natural Science",
    kind: "credits",
    minimumCredits: 4,
  });
  p.documents.push({
    ...p.documents[0],
    id: "official",
    auditMode: "official",
  });
  p.programs.push({
    ...p.programs[0],
    id: "official-program",
    documentId: "official",
  });
  p.requirements.push({
    ...p.requirements[0],
    id: "duplicate",
    documentId: "official",
    programId: "official-program",
  });
  assert.deepEqual(
    actionableRequirements(p).map((r) => r.id),
    ["r"],
  );
  let next = assignRequirement(
    p,
    "child",
    { subject: "CHEM", number: "1210" },
    "Spring2027",
    3,
    id,
  );
  assert.equal(requirementCoverage(next, "r").fulfilled, false);
  next = assignRequirement(
    next,
    "child",
    { subject: "CHEM", number: "1220" },
    "Spring2027",
    3,
    id,
  );
  assert.equal(requirementCoverage(next, "r").fulfilled, true);
});
test("a completed alternative stays visible after a later report update", () => {
  let p = addPlanningCourse(
    emptyPlan(),
    { subject: "ART", number: "2300" },
    "Spring2027",
    id,
  );
  p = addPlanningCourse(
    p,
    { subject: "MUSIC", number: "1101" },
    "Spring2027",
    id,
  );
  p = createAlternativeGroup(
    p,
    p.semesters.flatMap((s) => s.courses.map((c) => c.id)),
    "Spring2027",
    id,
  );
  p.semesters[0].courses[0].status = "completed";
  assert.equal(boardCourses(p).length, 1);
  assert.equal(boardCourses(p)[0].course.status, "completed");
});

test("assigning a planned course keeps its effective semester and excludes audit options", () => {
  const code = { subject: "MATH", number: "1151" };
  const p = fixture();
  p.semesters.push({
    documentId: "d",
    term: "Spring2027",
    reportedCredits: null,
    courses: [
      {
        ...code,
        id: "option",
        kind: "course",
        evidenceRole: "option",
        status: "planned",
        credits: null,
        page: 1,
      },
    ],
  });
  const added = addPlanningCourse(p, code, "Spring2027", id);
  const recordId = boardCourses(added)[0].course.id;
  const before = placeCourse(added, recordId, "Summer2027");
  const assigned = assignRequirement(before, "r", code, "Autumn2027", 3, id);
  assert.deepEqual(assigned.schedule.placements, before.schedule.placements);
  assert.deepEqual(assigned.allocations, [
    { courseId: recordId, requirementId: "r", confirmed: true },
  ]);
  assert.equal(assigned.schedule.groups[0].term, "Summer2027");
  assert.equal(requirementCoverage(assigned, "r").credits, 3);
  assert.equal(boardCourses(assigned).length, 1);
  const legacy = addPlanningCourse(fixture(), code, "Spring2027", id);
  delete legacy.semesters[0].courses[0].id;
  const linked = assignRequirement(legacy, "r", code, "Autumn2027", 3, id);
  assert.equal(linked.semesters.flatMap((s) => s.courses).length, 1);
  assert.equal(boardCourses(linked)[0].term, "Spring2027");
  assert.equal(
    linked.semesters[0].courses[0].id,
    linked.allocations[0].courseId,
  );
  for (const creditOrigin of ["transfer", "exam"]) {
    const transcript = {
      ...legacy.semesters[0],
      term: null,
      creditOrigin,
      courses: [
        { ...legacy.semesters[0].courses[0], id: "earned", status: "unknown" },
      ],
    };
    assert.throws(() =>
      assignRequirement(
        { ...legacy, semesters: [...legacy.semesters, transcript] },
        "r",
        code,
        "Autumn2027",
        3,
        id,
      ),
    );
  }
});

test("requirement assignments use the kept campus and discard a superseded credit lookup", () => {
  const code = { subject: "MATH", number: "1151" };
  const plan = fixture();
  plan.schedule.campuses = { Spring2027: "LMA", Autumn2027: "COL" };
  assert.equal(assignmentCampus(plan, code, "Autumn2027"), "COL");
  const kept = addPlanningCourse(plan, code, "Spring2027", id);
  const campus = assignmentCampus(kept, code, "Autumn2027");
  assert.equal(campus, "LMA");
  const assigned = assignRequirement(kept, "r", code, "Autumn2027", 3, id, campus);
  assert.equal(requirementCoverage(assigned, "r").credits, 3);
  const changed = structuredClone(kept);
  changed.schedule.campuses.Spring2027 = "COL";
  const moved = assignRequirement(changed, "r", code, "Autumn2027", 3, id, campus);
  assert.equal(requirementCoverage(moved, "r").credits, 0);
  assert.equal(boardCourses(moved)[0].term, "Spring2027");
});

test("a completed report requirement cannot acquire an unused course from the inspector", () => {
  const plan = fixture();
  plan.requirements[0].reportedStatus = "completed";
  const result = assignRequirement(plan, "r", { subject: "MATH", number: "1151" }, "Spring2027", 3, id);
  assert.equal(result, plan);
  assert.equal(result.allocations.length, 0);
  assert.equal(boardCourses(result).length, 0);
});
