import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePlanLines,
  detectPlanLayout,
} from "../../src/lib/planning/parser.ts";
import { planningLines } from "../../src/lib/planning/pdf-lines.ts";
import {
  programRole,
  auditPrograms,
} from "../../src/lib/planning/audit-groups.ts";

const row = (...values) => {
  const cells = values.map(([x, text, font = "body", height = 7]) => ({
    x,
    text,
    font,
    height,
  }));
  return { text: cells.map((c) => c.text).join(" "), cells, page: 1 };
};
const label = (text) => row([50, text]);
const heading = (text, x = 58) => row([x, text, "bold"]);
const read = (lines) => parsePlanLines(lines, detectPlanLayout(lines)).plan;
const courses = (p) => p.semesters.flatMap((s) => s.courses);
test("student export separates hours earned, wrapped section, grade and status from the title", () => {
  const plan = read([
    label("Name: Private Example"),
    label("Autumn 2026 - 3 hours attempted, 3 hours earned"),
    row(
      [40, "Course or Activity"],
      [300, "Hours"],
      [350, "Grade"],
      [405, "Status"],
    ),
    row(
      [40, "TEST 1234 A long title"],
      [300, "3"],
      [350, "B+"],
      [405, "Taken"],
    ),
    row([40, "(0020)"]),
    row([40, "TEST 9999 Private Meeting"], [300, "-"], [405, "Activity"]),
    label("12-23-2026, 11:40 am 1 of 1"),
  ]);
  const [term] = plan.semesters;
  assert.equal(term.term, "Autumn2026");
  assert.equal(term.reportedCredits, 3);
  assert.equal(term.courses.length, 1);
  const [c] = term.courses;
  assert.deepEqual(
    [c.title, c.section, c.bdpGrade, c.status],
    ["A long title", "0020", "B+", "completed"],
  );
  assert.equal(plan.documents[0].asOf, "2026-12-23");
  assert.doesNotMatch(JSON.stringify(plan), /Private/);
});
test("OSU transfer transcript imports only the equivalent, never sending grade or identity", () => {
  const plan = read([
    label("Private Name"),
    label("EY 2024 Generated Date 12-22-2026, 04:15 am (GMT-05:00) US/Eastern"),
    label("External College Official"),
    row([30, "Courses"], [280, "Equivalent"]),
    row(
      [30, "PREV 1010 •"],
      [90, "Previous Study"],
      [280, "TEST 1234 •"],
      [360, "New Pro-"],
      [535, "Complete"],
    ),
    row([30, "Fall 2024 • 3 credits • A"], [280, "gram"]),
    row([280, "Spring 2025 • 3 credits • KB"]),
    row(
      [30, "PREV 9999 •"],
      [280, "TEST 9999 •"],
      [360, "Still pending"],
      [535, "Pending"],
    ),
    row([280, "Spring 2025 • 3 credits • KA"]),
  ]);
  assert.equal(plan.documents[0].transferTranscript, true);
  assert.equal(plan.semesters[0].creditOrigin, "transfer");
  assert.deepEqual(
    courses(plan).map((c) => [c.title, c.bdpGrade, c.term, c.credits]),
    [["New Program", "KB", "Spring2025", 3]],
  );
  assert.doesNotMatch(
    JSON.stringify(plan),
    /Private|PREV|9999|External College/,
  );
});
test("print lines keep a row whose two baselines straddle a rounding boundary", () => {
  const items = [
    [45, 100.4, "TEST 1234"],
    [390, 101.4, "3 HOURS"],
    [45, 93, "TEST 4567"],
  ].map(([x, y, str]) => ({ transform: [1, 0, 0, 1, x, y], str }));
  assert.deepEqual(
    planningLines(items, 1).map((l) => l.text),
    ["TEST 1234 3 HOURS", "TEST 4567"],
  );
});
test("expanded audit keeps large choice sets out of personal attempts and unmatched work out of GE", () => {
  const lines = [
    row([45, "Private Name", "bold"], [165, "Advisors", "bold"]),
    label("999999999 Private Advisor"),
    label("Courses Progress 2 taken 1 remaining"),
    heading("Example - BA - EXAMPLE-BA"),
    label("Applied Version: AU2023"),
    label("Catalog Term: Autumn 2025"),
    heading("Breadth", 88),
    label("Take at least 1 course that matches the following:"),
    ...Array.from({ length: 155 }, (_, i) =>
      row([127, "TEST " + (2000 + i), "chip", 5.5]),
    ),
    row(
      [116, "TEST 2001"],
      [167, "Actual class"],
      [401, "3 HOURS"],
      [430, "CURRENTLY TAKING IN SPRING '27"],
    ),
    heading(
      "Civic Literacy - State of Ohio Requirement for Students Graduating Spring 2030 or Later",
    ),
    heading("Civic Literacy", 85),
    label("Take at least 1 course that matches the following:"),
    heading("New General Education Requirements - AU2026"),
    heading("Writing", 85),
    label("Take at least 1 course that matches the following:"),
    heading("General World Language Requirement"),
    heading("Language", 85),
    label("Take at least 4 hours in total"),
    row(
      [56, "Sample - BS - SAMPLE-BS", "bold"],
      [215, "Only available in Planned View"],
    ),
    heading("Unmatched courses"),
    row(
      [66, "TEST 6789"],
      [120, "Example class"],
      [380, "2 HOURS"],
      [420, "TAKEN IN AUTUMN SESSION 2 '26"],
      [512, "B"],
    ),
  ];
  const plan = read(lines);
  assert.equal(plan.auditMode, "official");
  assert.equal(plan.requirements[0].alternatives.length, 155);
  assert.deepEqual(
    courses(plan).map((c) => [c.number, c.status, c.term]),
    [
      ["2001", "in-progress", "Spring2027"],
      ["6789", "completed", "Autumn2026"],
    ],
  );
  assert.equal(plan.allocations.length, 1);
  assert.equal(programRole(plan, plan.programs[0]), "declared");
  assert.equal(programRole(plan, plan.programs.at(-1)), "intended");
  assert.equal(auditPrograms(plan, plan.programs[0]).length, 4);
  assert.doesNotMatch(JSON.stringify(plan), /Private|999999999/);
});
test("standard audit reassembles term columns after continuation and isolates unmatched and sending rows", () => {
  const plan = read([
    label("AUDIT REPORT"),
    label("PROGRAMS"),
    label("Example - BS - TEST-BS"),
    label("Courses"),
    label("Taken In Progress Remaining Unmatched"),
    label("Example - BS - TEST-BS"),
    label("Foundations (Courses: (1 taken))"),
    row(
      [45, "–– Literacy (through TEST 1111 A long title"],
      [455, "Autumn '26"],
      [523, "KA"],
    ),
    label("continued (3 hours))"),
    label("Transferred from Private College: PREV 2000 (Spring '25)"),
    label("Unmatched Courses"),
    row([45, "TEST 2222 Example (3 hours)"], [455, "Spring '27"]),
  ]);
  assert.equal(plan.auditMode, "official");
  assert.deepEqual(
    courses(plan)
      .map((c) => [c.number, c.credits, c.bdpGrade, c.status])
      .sort(),
    [
      ["1111", 3, "KA", "completed"],
      ["2222", 3, undefined, "in-progress"],
    ],
  );
  assert.equal(plan.allocations.length, 1);
  assert.doesNotMatch(JSON.stringify(plan), /Private|PREV/);
});

test("three degrees, thousands of choices and hundreds of attempts survive save, restore and refresh", async () => {
  const { importPlanningFiles } =
    await import("../../src/lib/planning/batch-import.ts");
  const { emptyPlan, planSchema } =
    await import("../../src/lib/planning/model.ts");
  const { planningPrograms } =
    await import("../../src/lib/planning/programs.ts");
  const lines = [
    label("Courses Progress"),
    ...["FIRST", "SECOND", "THIRD"].flatMap((subject, i) => [
      heading("Test Degree - " + subject + "-BS"),
      label("Applied Version: AU2025"),
      heading("Electives", 86),
      label("Take at least 1 course that matches the following:"),
      ...Array.from({ length: 1200 }, (_, j) =>
        row([127, subject + " " + (1000 + j), "chip", 5.5]),
      ),
      ...Array.from({ length: 125 }, (_, j) =>
        row(
          [116, subject + " " + (1000 + j)],
          [175, "Student work"],
          [401, "3 HOURS"],
          [431, "PLANNED FOR AUTUMN '" + (27 + i)],
        ),
      ),
    ]),
    heading("New General Education Requirements - AU2026"),
    heading("Writing", 85),
    label("Take at least 1 course that matches the following:"),
  ];
  const files = [{ name: "report.pdf", size: 1000 }];
  const run = (existing) =>
    importPlanningFiles(files, {
      existing,
      replace: false,
      signal: new AbortController().signal,
      extract: async () => read(lines),
    });
  const first = await run(emptyPlan());
  assert.equal(first.failed, 0);
  const saved = planSchema.parse(JSON.parse(JSON.stringify(first.plan)));
  assert.equal(courses(saved).length, 375);
  assert.equal(planningPrograms(saved).length, 3);
  for (const degree of planningPrograms(saved)) {
    assert.equal(auditPrograms(saved, degree).length, 2);
    assert.equal(
      saved.requirements.find((r) => r.programId === degree.id).alternatives
        .length,
      1200,
    );
  }
  const again = await run(saved);
  assert.equal(again.unchanged, 1);
  assert.equal(again.plan.documents.length, 1);
  assert.equal(courses(again.plan).length, 375);
});

test("expanded transfer stamp can precede its only course across a page break", () => {
  const plan = read([
    label("Courses Progress"),
    heading("Test Degree - EXAMPLE-BA"),
    label("Applied Version: AU2023"),
    heading("Writing", 85),
    label("Take at least 1 course that matches the following:"),
    label("Following courses do not count:"),
    label("TEST 9999"),
    row([401, "3 HOURS"], [433, "TRANSFERRED AUTUMN '26"], [512, "KA"]),
    { ...row([144, "TEST 2222"], [202, "Introductory Writing"]), page: 2 },
    label("Transferred from Private College"),
    label("Advanced Placement Tests-OTHER(Score-3 )"),
  ]);
  assert.deepEqual(
    courses(plan).map((c) => [c.subject, c.bdpGrade, c.credits, c.term]),
    [["TEST", "KA", 3, "Autumn2026"]],
  );
  assert.equal(plan.requirements[0].alternatives.length, 1);
  assert.deepEqual(plan.requirements[0].auditConditions.excluded, [
    "TEST 9999",
  ]);
  assert.doesNotMatch(JSON.stringify(plan), /Private|Score/);
});

test("policy constraints keep minimums and exclusions apart from personal marks and eligible options", () => {
  const p = read([
    label("Courses Progress"),
    heading("Test Degree - EXAMPLE-BA"),
    label("Applied Version: AU2023"),
    heading("Foundation", 85),
    label(
      "Take at least 6 hours from the following subject codes: ECON, TEST.",
    ),
    label("Minimum grade of C"),
    label("At most 1 course from the same subject codes."),
    label(
      "At most 3 hours with the following grading option: Stellic Transfer Grade Basis.",
    ),
    label("Following courses do not count:"),
    label("TEST 9876"),
    row(
      [85, "2.0 GPA Required in the Specialization", "bold"],
      [400, "CGPA 3.987"],
    ),
  ]);
  assert.deepEqual(p.requirements[0].auditConditions, {
    grade: "C",
    differentSubjects: true,
    departments: ["ECON", "TEST"],
    transferLimit: 3,
    excluded: ["TEST 9876"],
  });
  assert.equal(p.requirements[0].alternatives.length, 0);
  assert.equal(p.requirements[1].auditConditions.gpa, 2);
  assert.doesNotMatch(JSON.stringify(p), /3\.987/);
});

test("a stand-alone requirement after a choice does not satisfy that previous choice", () => {
  const expanded = read([
    label("Courses Progress"),
    heading("Example - EXAMPLE-BA"),
    label("Applied Version: AU2023"),
    heading("Core", 85),
    heading("Math choice", 114),
    label("Take at least 1 course that matches the following:"),
    row([156, "TEST 1151"], [194, "TEST 1131"]),
    row(
      [116, "CODE 2111"],
      [165, "Computing"],
      [400, "3 HOURS"],
      [440, "PLANNED FOR SPRING '27"],
    ),
  ]);
  const standard = read([
    label("AUDIT REPORT"),
    label("Example - EXAMPLE-BA"),
    label("Taken In Progress Planned Remaining"),
    label("Core (Courses: (1 remaining, 1 planned))"),
    label("–– Math choice (Courses: (1 remaining))"),
    row([45, "–– CODE 2111 Computing (3 hours)"], [455, "Spring '27"]),
  ]);
  for (const p of [expanded, standard]) {
    const r = p.requirements.find(
      (x) => x.id === p.allocations.find((a) => a.confirmed).requirementId,
    );
    assert.match(r.title, /^CODE 2111/);
    assert.equal(r.parentId, p.requirements[0].id);
    assert.ok(
      !p.requirements[1].alternatives.some((x) => x.subject === "CODE"),
    );
  }
});
