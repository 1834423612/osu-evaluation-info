import test from "node:test";
import assert from "node:assert/strict";
import {
  readPathway,
  materialize,
} from "../../scripts/planning/pathway-fixture.mjs";
import { copyPathway } from "../../src/lib/lists/course-selections.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { indivisible } from "../../src/lib/planning/sync-rows.ts";
import { shareableSemesters } from "../../src/lib/planning/share-snapshot.ts";
import { placedCatalogEvidence } from "../../src/lib/planning/schedule.ts";
import { calculateGpa } from "../../src/lib/gpa/calculation.ts";
import {
  projectTimetable,
  publicTimetable,
} from "../../src/lib/calendar/timetable.ts";
import { creditNote } from "../../src/lib/timetable/credits.ts";
import { exportWeek } from "../../src/lib/timetable/week.ts";
import { sheetLayout } from "../../src/lib/timetable/sheet.ts";

const terms = materialize(readPathway("PSYCH-BS"), "standard");
const term = "Autumn2026";
function draft(input = terms) {
  let id = 0;
  const workspace = copyPathway(
    emptyPlan(),
    input,
    "Psychology",
    "COL",
    "scenario-test",
    () => "slot-" + ++id,
  );
  return planSchema
    .parse(JSON.parse(JSON.stringify(workspace)))
    .scenarios.at(-1).plan;
}

function catalog(code, min, max = min) {
  const [subject, catalogNumber] = code.split(" ");
  return {
    subject,
    catalogNumber,
    campusCode: "COL",
    termCode: "1268",
    title: "Catalog " + code,
    academicCareer: "Undergraduate",
    creditsMin: min,
    creditsMax: max,
    sections: [
      {
        section: "0010",
        classNumber: "12345",
        session: "Full",
        component: "Lecture",
        instructionMode: "In Person",
        instructors: [],
        meetings: [],
      },
    ],
  };
}

test("PSYCH-BS AU26 keeps 12 catalog credits and 4 separate private estimates", () => {
  const plan = draft();
  const roster = [
    "GENED 1201",
    "ENGLISH 1110.01",
    "MATH 1151",
    "PSYCH 1100",
  ].map((code, i) => catalog(code, [1, 3, 5, 3][i]));
  const table = projectTimetable(plan, term, roster, [], true);
  const refs = table.courses.filter((c) => c.creditSource === "reference");
  assert.deepEqual(
    refs.map((c) => [c.code, c.credits]),
    [
      ["ARTSSCI 1100.15", 1],
      ["HISTORY 2003", 3],
    ],
  );
  assert.match(refs[0].title, /survey/i);
  assert.match(refs[1].title, /American Civics/);
  assert.equal(creditNote(refs[0], "zh"), "规划参考");
  assert.equal(creditNote(refs[1], "en"), "Plan estimate");
  assert.equal(
    table.courses.filter((c) => c.creditSource === "catalog").length,
    4,
  );
  assert.equal(
    table.courses.reduce((n, c) => n + c.credits, 0),
    16,
  );
  assert.ok(
    plan.semesters.every((s) => s.courses.every((c) => c.credits === null)),
  );
  assert.equal(placedCatalogEvidence(plan).size, 0);
  assert.deepEqual(calculateGpa(plan), calculateGpa(emptyPlan()));
  assert.equal(projectTimetable(plan, term, roster, []).courses.length, 0);
  assert.throws(() => publicTimetable(table, false), /Private/);
  assert.ok(
    [...shareableSemesters(plan).values()].every((s) =>
      s.courses.every((c) => c.credits === null && !("pathwayEstimate" in c)),
    ),
  );
  assert.equal(indivisible("pathwayEstimate"), true);
  function sheet(busyOnly) {
    return sheetLayout({
      table,
      locale: "zh",
      week: exportWeek(table, "2026-08-24", true, busyOnly),
      wholeTerm: true,
      details: true,
      busyOnly,
    });
  }
  assert.match(JSON.stringify(sheet(false).rows), /规划参考/);
  assert.doesNotMatch(JSON.stringify(sheet(true)), /HISTORY|Survey|规划参考/);
});

test("manual list hours are estimates, never assumed for an unverified alternative", () => {
  const input = structuredClone(terms);
  const rows = input[0].items;
  const history = rows.find((i) => i.code === "HISTORY 2003");
  Object.assign(history, {
    observed: "",
    title: "My planning label",
    credits: 2.5,
  });
  const survey = rows.find((i) => i.code === "ARTSSCI 1100.15");
  Object.assign(survey, { observed: "", original: "EXP 1100.02" });
  const table = projectTimetable(draft(input), term, [], [], true);
  assert.equal(table.courses.find((r) => r.code === survey.code).credits, null);
  const row = table.courses.find((r) => r.code === history.code);
  assert.equal(row.credits, 2.5);
  assert.equal(row.title, "My planning label");
  assert.equal(row.creditSource, "reference");
});

test("an explicit zero-hour FAES observation remains distinct from unknown hours", () => {
  const input = materialize(readPathway("ANIMSC-BS"), "standard");
  const owner = input.find((t) => t.items.some((i) => i.code === "FAES 3191"));
  const row = projectTimetable(
    draft(input),
    owner.term,
    [],
    [],
    true,
  ).courses.find((r) => r.code === "FAES 3191");
  assert.equal(row.credits, 0);
  assert.equal(row.creditSource, "reference");
});

test("exact fixed or variable catalog credits override a pathway estimate", () => {
  const plan = draft();
  const actual = projectTimetable(
    plan,
    term,
    [catalog("ARTSSCI 1100.15", 2), catalog("HISTORY 2003", 1, 4)],
    [],
    true,
  ).courses;
  const survey = actual.find((r) => r.code === "ARTSSCI 1100.15");
  assert.equal(survey.credits, 2);
  assert.equal(survey.creditSource, "catalog");
  const history = actual.find((r) => r.code === "HISTORY 2003");
  assert.equal(history.credits, null);
  assert.deepEqual(history.creditRange, { min: 1, max: 4 });
});

test("registration never publishes a private estimate or a draft title", () => {
  const plan = draft();
  const history = plan.semesters[0].courses.find(
    (c) => c.subject === "HISTORY",
  );
  history.userStatus = "registered";
  history.title = "Private draft title";
  const live = projectTimetable(plan, term, [], []);
  assert.equal(live.courses.length, 1);
  assert.equal(live.courses[0].credits, null);
  assert.equal(live.courses[0].title, "HISTORY 2003");
  assert.doesNotMatch(
    JSON.stringify(publicTimetable(live, false)),
    /Private|pathwayEstimate/,
  );
});

test("a reference never follows edits, campus changes or a move, and old drafts stay unknown", () => {
  for (const change of ["code", "campus", "term", "legacy"]) {
    const plan = draft();
    const history = plan.semesters[0].courses.find(
      (c) => c.subject === "HISTORY",
    );
    if (change === "code") history.number = "2004";
    if (change === "campus") plan.schedule.campuses[term] = "MNS";
    if (change === "term")
      plan.schedule.placements.push({
        courseId: history.id,
        term: "Spring2027",
      });
    if (change === "legacy") delete history.pathwayEstimate;
    const row = projectTimetable(
      plan,
      change === "term" ? "Spring2027" : term,
      [],
      [],
      true,
    ).courses.find((r) => r.code === history.subject + " " + history.number);
    assert.equal(row.credits, null, change);
    if (change === "legacy") {
      assert.match(row.title, /American Civics/);
      const updated = projectTimetable(
        plan,
        term,
        [catalog("HISTORY 2003", 3)],
        [],
        true,
      ).courses.find((r) => r.code === "HISTORY 2003");
      assert.equal(updated.credits, 3);
      assert.equal(updated.creditSource, "catalog");
    }
  }
});
