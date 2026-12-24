import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import {
  clearActivePlan,
  removeReportSource,
  reportSources,
} from "../../src/lib/planning/report-sources.ts";
import {
  createScenario,
  editScenario,
  scenarioPlan,
} from "../../src/lib/planning/scenarios.ts";

const doc = (id, source, auditMode = "unknown") => ({
  id,
  source,
  auditMode,
  catalogTerm: null,
  pdfOrigin: "export",
});
const program = (documentId, code) => ({
  id: documentId + "-p",
  documentId,
  code,
  declaration: "unknown",
  appliedVersion: "AU2026",
  catalogTerm: null,
  remainingCredits: null,
});
const reference = {
  programId: 42,
  versionId: 99,
  edition: "20261201-r01",
  treeId: "99.0123456789abcdef0123",
  label: "AU2026",
  state: "published",
};
const course = (documentId, id, number) => ({
  id,
  documentId,
  kind: "course",
  subject: "TEST",
  number,
  status: "planned",
  evidenceRole: "observation",
  credits: null,
  page: null,
});
function fixture() {
  const plan = emptyPlan();
  plan.documents = [
    doc("student", "student-plan"),
    doc("local", "manual"),
    doc("rules", "manual"),
    doc("audit", "expanded-audit", "official"),
  ];
  plan.programs = [
    { ...program("rules", "SAMPLE-BS"), reference },
    { ...program("audit", "SAMPLE-BS"), title: "TEST 1234 3h Completed A-" },
  ];
  plan.requirements = [
    {
      id: "r",
      programId: "audit-p",
      documentId: "audit",
      parentId: null,
      kind: "courses",
      minimumCourses: 1,
      minimumCredits: null,
      page: 1,
      alternatives: [],
    },
  ];
  plan.semesters = [
    {
      documentId: "student",
      term: "Autumn 2027",
      reportedCredits: 3,
      courses: [
        {
          ...course("student", "graded", "1234"),
          page: 1,
          status: "completed",
          bdpGrade: "B+",
          credits: 3,
          section: "0010",
          session: "1",
          personalResult: {
            term: "Autumn2027",
            campus: "COL",
            grade: "A-",
            hours: 3,
          },
        },
        { ...course("student", "slot", "1235"), kind: "placeholder" },
      ],
    },
    {
      documentId: "student",
      term: "Spring2027",
      reportedCredits: 3,
      courses: [course("student", "draft", "2345")],
    },
    {
      documentId: "audit",
      term: null,
      reportedCredits: null,
      courses: [
        { ...course("audit", "option", "2345"), evidenceRole: "option" },
      ],
    },
    {
      documentId: "local",
      term: "Autumn2027",
      reportedCredits: null,
      courses: [course("local", "keep", "3456")],
    },
  ];
  plan.allocations = ["graded", "keep"].map((courseId) => ({
    courseId,
    requirementId: "r",
    confirmed: true,
  }));
  plan.schedule = {
    terms: ["Spring2027", "Autumn2027"],
    placements: [{ courseId: "draft", term: "Autumn2027" }],
    groups: [
      {
        id: "g",
        kind: "alternatives",
        term: "Autumn2027",
        courseIds: ["draft", "keep"],
        selectedCourseId: "draft",
        credits: { draft: 3, keep: 4 },
      },
    ],
    sectionChoices: {
      Autumn2027: { "TEST 2345": ["12"], "TEST 3456": ["23"] },
    },
  };
  return planSchema.parse(plan);
}

test("one row per source counts only actual courses, keeps document indexes and does not expose private fields", () => {
  const plan = fixture();
  plan.documents.push(
    doc("explore", "standard-audit", "planned"),
    doc("unknown", "compact-audit"),
  );
  plan.programs.push({
    ...program("unknown", null),
    title: "TEST 1234 3h Completed A-",
  });
  const rows = reportSources(plan);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["student", "manual", "reference", "official", "planned", "other"],
  );
  assert.deepEqual(rows[0], {
    id: "student",
    index: 1,
    source: "student-plan",
    kind: "student",
    catalogTerm: null,
    terms: ["Spring2027", "Autumn2027"],
    courses: 2,
    requirements: 0,
    programs: [],
    notes: 1,
    links: 1,
    removable: true,
  });
  assert.equal(rows[1].removable, false);
  assert.equal(rows[2].removable, true);
  assert.equal(rows[3].courses, 0);
  assert.equal(rows[3].requirements, 1);
  assert.equal(rows[3].links, 2);
  assert.deepEqual(rows[3].programs, ["SAMPLE-BS · AU2026"]);
  assert.doesNotMatch(JSON.stringify(rows), /TEST 1234|Completed|A-|B\+|0010/);
});

test("removing an imported source protects local work, keeps grade notes local and prunes only dead links", () => {
  const plan = fixture(),
    before = structuredClone(plan);
  const next = removeReportSource(plan, "student");
  assert.deepEqual(plan, before);
  assert.deepEqual(next.documents, plan.documents.slice(1));
  assert.deepEqual(next.programs, plan.programs);
  assert.deepEqual(next.allocations, plan.allocations.slice(1));
  assert.deepEqual(next.schedule.placements, []);
  assert.deepEqual(next.schedule.groups[0].courseIds, ["keep"]);
  assert.equal(next.schedule.groups[0].selectedCourseId, null);
  assert.deepEqual(next.schedule.groups[0].credits, { keep: 4 });
  assert.deepEqual(next.schedule.sectionChoices.Autumn2027, {
    "TEST 3456": ["23"],
  });
  const notes = next.semesters
    .flatMap((s) => s.courses)
    .filter((c) => c.personalResult);
  assert.equal(notes.length, 1);
  assert.deepEqual(
    notes[0].personalResult,
    before.semesters[0].courses[0].personalResult,
  );
  assert.equal(notes[0].documentId, "local");
  assert.equal(notes[0].bdpGrade, undefined);
  assert.equal(notes[0].credits, null);
  assert.equal(notes[0].status, "planned");
  assert.equal(notes[0].section, "0010");
  assert.equal(notes[0].session, "1");
  assert.equal(notes[0].page, null);
  assert.equal(removeReportSource(next, "student"), next);
  assert.equal(removeReportSource(next, "local"), next);
});

test("manual courses, other programs and shared section choices survive individual removal", () => {
  const plan = fixture();
  plan.semesters.at(-1).courses.push(course("local", "also", "2345"));
  const without = removeReportSource(plan, "rules");
  assert.deepEqual(
    without.programs.map((p) => p.id),
    ["audit-p"],
  );
  assert.deepEqual(without.semesters, plan.semesters);
  assert.deepEqual(without.schedule, plan.schedule);
  const next = removeReportSource(without, "student");
  assert.deepEqual(next.schedule.sectionChoices, plan.schedule.sectionChoices);
  const last = removeReportSource(next, "audit");
  assert.deepEqual(last.allocations, []);
  assert.equal(last.programs.length, 0);
  assert.ok(last.semesters.some((s) => s.courses.some((c) => c.id === "keep")));
  assert.equal(planSchema.safeParse(last).success, true);
});

test("section selections owned by an unselected alternative are not discarded", () => {
  const plan = fixture();
  plan.semesters.at(-1).courses[0].number = "2345";
  const next = removeReportSource(plan, "student");
  assert.deepEqual(next.schedule.sectionChoices, plan.schedule.sectionChoices);
  assert.equal(next.schedule.groups[0].selectedCourseId, null);
});

test("a source with mixed course or reference ownership is never removed as one report", () => {
  const plan = fixture();
  plan.semesters[0].courses[0].documentId = "audit";
  plan.semesters.push({
    documentId: "rules",
    term: null,
    reportedCredits: null,
    courses: [course("rules", "unsafe", "9999")],
  });
  assert.equal(planSchema.safeParse(plan).success, true);
  for (const row of reportSources(plan)) {
    assert.equal(row.removable, false);
    assert.equal(removeReportSource(plan, row.id), plan);
  }
});

test("deleting the last PDF clears old report metadata without clearing the user's schedule", () => {
  const plan = emptyPlan();
  plan.source = "expanded-audit";
  plan.auditMode = "official";
  plan.appliedVersion = "AU2022";
  plan.catalogTerm = "Autumn2022";
  plan.documents = [
    {
      ...doc("a", "expanded-audit", "official"),
      catalogTerm: plan.catalogTerm,
    },
  ];
  plan.schedule.terms = ["Spring2027"];
  const result = removeReportSource(plan, "a");
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    ...emptyPlan(),
    schedule: plan.schedule,
  });
});

test("a note alone creates private work without reviving the original enrollment evidence", () => {
  const plan = emptyPlan();
  plan.documents.push(doc("s", "student-plan"));
  const entry = course("s", "c", "1001");
  entry.personalResult = { term: "Spring2027" };
  plan.semesters.push({
    documentId: "s",
    term: "Spring2027",
    courses: [entry],
    reportedCredits: null,
  });
  const next = removeReportSource(plan, "s");
  assert.equal(next.documents.length, 1);
  assert.equal(next.documents[0].source, "manual");
  assert.notEqual(next.documents[0].id, "s");
  assert.equal(next.semesters[0].documentId, next.documents[0].id);
  assert.deepEqual(next.semesters[0].courses[0].personalResult, {
    term: "Spring2027",
  });
  assert.equal(reportSources(next)[0].notes, 1);
});

test("an ambiguous note or exhausted local capacity blocks removal before any data is lost", () => {
  const plan = fixture();
  const graded = plan.semesters[0].courses[0];
  graded.subject = null;
  assert.equal(reportSources(plan)[0].removable, false);
  assert.equal(removeReportSource(plan, "student"), plan);
  graded.subject = "TEST";
  for (const [id, term] of [
    ["two", "Spring2025"],
    ["three", "Summer2025"],
  ]) {
    plan.semesters[0].courses.push({ ...graded, id, personalResult: { term } });
  }
  while (plan.semesters.length < 200) {
    plan.semesters.push({
      documentId: "local",
      term: "Spring2028",
      reportedCredits: null,
      courses: [],
    });
  }
  assert.equal(planSchema.safeParse(plan).success, true);
  assert.equal(reportSources(plan)[0].removable, false);
  assert.equal(removeReportSource(plan, "student"), plan);
  // An existing open local semester makes all three notes safe to retain.
  plan.semesters.at(-1).term = "Spring2025";
  assert.equal(reportSources(plan)[0].removable, true);
  const after = removeReportSource(plan, "student");
  assert.equal(after.semesters.length, 200);
  assert.equal(
    after.semesters.flatMap((s) => s.courses).filter((c) => c.personalResult)
      .length,
    3,
  );
});

test("clearing only the active board preserves both calendar settings and independent scenarios", () => {
  const workspace = createScenario(fixture(), "Alternate", "other", fixture());
  const calendars = [
    {
      id: "mine",
      title: "Schedule",
      kind: "simulation",
      events: [],
      updatedAt: "2026-11-23",
    },
  ];
  workspace.schedule.calendars = calendars;
  const original = { mode: "original", locale: "zh" };
  workspace.schedule.officialCalendarPresentation = original;
  const before = planSchema.parse(workspace);
  const main = editScenario(before, null, clearActivePlan);
  assert.deepEqual(main.documents, []);
  assert.deepEqual(main.schedule, {
    ...emptyPlan().schedule,
    calendars: before.schedule.calendars,
    officialCalendarPresentation: original,
  });
  assert.deepEqual(main.scenarios, before.scenarios);
  assert.deepEqual(clearActivePlan(before), main);
  const other = editScenario(before, "other", clearActivePlan);
  assert.deepEqual(other.documents, before.documents);
  assert.deepEqual(other.schedule, before.schedule);
  assert.deepEqual(scenarioPlan(other, "other").documents, []);
});
