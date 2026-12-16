import assert from "node:assert/strict";
import test from "node:test";
import { importPlanningFiles } from "../../src/lib/planning/batch-import.ts";
import { setCourseUserStatus } from "../../src/lib/planning/course-status.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import { setSemesterCampus } from "../../src/lib/planning/schedule.ts";
import { fixture, record } from "./reference-fixtures.mjs";

function emptyBoard() {
  const plan = setSemesterCampus(emptyPlan(), "Spring2027", "MNS");
  plan.schedule.terms = ["Spring2027"];
  plan.schedule.officialCalendarPresentation = {
    mode: "original",
    locale: "zh",
  };
  plan.schedule.calendars = [
    {
      id: "personal",
      title: "Office hours",
      kind: "personal",
      events: [],
      updatedAt: "2026-12-12T12:00:00Z",
    },
  ];
  plan.schedule.simulationPreferences = {
    Spring2027: { compact: true, buffer: 15, blocked: [] },
  };
  plan.hiddenPrograms = ["TEST-BA"];
  return createScenario(plan, "Alternative", "alt");
}

const scan = () =>
  parsePlanLines(
    ["Autumn 2026", "Columbus", "MATH 1151 5h Completed"].map((text) => ({
      text,
      page: 1,
    })),
    "student-plan",
  ).plan;

function importScan(existing, replace = false) {
  return importPlanningFiles([{ name: "scan.pdf", size: 100 }], {
    existing,
    replace,
    signal: new AbortController().signal,
    extract: async () => scan(),
  });
}

test("the first report preserves an empty board's private settings and other plans", async () => {
  const existing = emptyBoard();
  const { plan, imported } = await importScan(existing);
  assert.equal(imported, 1);
  assert.equal(plan.schedule.campuses?.Spring2027, "MNS");
  assert.deepEqual(plan.schedule.terms, ["Spring2027"]);
  assert.equal(plan.schedule.simulationPreferences.Spring2027.buffer, 15);
  assert.equal(plan.schedule.calendars[0].id, "personal");
  assert.equal(plan.schedule.officialCalendarPresentation.locale, "zh");
  assert.deepEqual(plan.hiddenPrograms, ["TEST-BA"]);
  assert.equal(plan.scenarios[0].id, "alt");
  assert.equal(plan.source, "student-plan");
  assert.equal(plan.semesters[0].campus, "COL");
  assert.equal(plan.semesters[0].courses[0].credits, 5);
  assert.equal(plan.semesters[0].courses[0].status, "completed");
  assert.equal(existing.semesters.length, 0);
});

test("explicit replacement still starts with the incoming report", async () => {
  const { plan } = await importScan(emptyBoard(), true);
  assert.equal(plan.schedule.campuses?.Spring2027, undefined);
  assert.equal(plan.schedule.calendars?.length ?? 0, 0);
  assert.equal(plan.scenarios?.length ?? 0, 0);
  assert.equal(plan.semesters[0].courses[0].subject, "MATH");
});

test("removing a drop label cannot promote a forecast to a confirmed course match", () => {
  const input = fixture("TEST 3210");
  Object.assign(input.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
    college: "Example",
  });
  input.options.degree = {
    entry: "1272",
    graduation: "1288",
    admission: "admitted",
    education: "auto",
  };
  const suggestion = {
    kind: "season",
    term: "Spring2028",
    observedTerm: "1272",
    intent: {
      programId: input.tree.program.id,
      versionId: input.tree.version.id,
      treeId: input.tree.version.treeId,
      edition: input.tree.edition,
      path: "0",
    },
  };
  record(input, "TEST 3210", "planned", "Spring2028", null, {
    studySuggestion: suggestion,
  });
  const courseId = input.plan.semesters[0].courses[0].id;
  for (const status of ["dropped-no-w", "withdrawn-w"]) {
    const dropped = setCourseUserStatus(input.plan, courseId, status);
    assert.equal(solveReference({ ...input, plan: dropped }).matches.length, 0);
    const reopened = planSchema.parse(JSON.parse(JSON.stringify(dropped)));
    const plan = setCourseUserStatus(reopened, courseId, undefined);
    const row = plan.semesters[0].courses[0];
    assert.equal(row.userStatus, undefined);
    assert.equal(row.credits, null);
    assert.equal(solveReference({ ...input, plan }).matches.length, 0);
    assert.deepEqual(row.studySuggestion, suggestion);
  }
});
