import { test } from "node:test";
import assert from "node:assert/strict";
import { genericRequirementTemplates } from "../../src/lib/planning/generic-template.ts";
import { compactRows } from "../../src/lib/planning/compact-report.ts";
import {
  parsePlanLines,
  detectPlanLayout,
} from "../../src/lib/planning/parser.ts";
import { programRole } from "../../src/lib/planning/audit-groups.ts";

// Synthetic Compact export. The two columns wrap at different visual rows.
function fixture() {
  let page = 0;
  const lines = [];
  const cell = (x, text, height = 8.5, font = "regular") => ({
    x,
    text,
    height,
    font,
  });
  function row(...cells) {
    cells = cells.flat().filter(Boolean);
    lines.push({ page, text: cells.map((c) => c.text).join(" "), cells });
  }
  function panel(offset) {
    return (label, course, term, grade) =>
      [label, course, term, grade].map(
        (text, i) =>
          text &&
          cell(
            offset + [45, 193, 242, 277.67][i],
            text,
            8.5,
            course === "Course" ? "heading" : "regular",
          ),
      );
  }
  function section(...title) {
    page++;
    row(
      cell(40, "Student:", 10, "heading"),
      cell(128, "Private Example", 10),
      cell(316, "Student id:", 10, "heading"),
      cell(404, "1234567890", 10),
    );
    row(
      cell(40, "Advisor:", 10, "heading"),
      cell(128, "private@example.org", 10),
    );
    row(cell(40, "Milestones", 10, "heading"));
    for (const part of title) row(cell(40, part, 11, "heading"));
  }
  const left = panel(0),
    right = panel(276);
  return { row, cell, lines, section, left, right };
}

test("compact columns retain wrapped credits, courses, unmet choices and declaration", () => {
  const { row, cell, lines, section, left, right } = fixture();
  section("Example - BSBUSADM - DEMO-BS", "(not declared)");
  row(cell(40, "Planned:", 10, "heading"), cell(128, "12 hours", 10));
  row(
    left("Foundation", "Course", "Term", "Gr"),
    right("Core", "Course", "Term", "Gr"),
  );
  row(
    left("MATH 1131 or 1151 Calculus", "MATH", "AU '26", "B+"),
    right("CSE 1111"),
  );
  row(left(null, "1131 (5)"), right("Business", "BUS", "SP '27"));
  row(
    left("ENGLISH 1110 Writing and", "ENGLISH", "SP '27"),
    right(null, "TECH 3400"),
  );
  row(left("Literacy", "1110.01 (3)"), right(null, "(1.5)"));
  row(left(null, "(In"));
  row(left(null, "Progress)"), right("Region", "(slot)", "AU '27"));
  section("Example - UGRD - Pre Major", "- DEMO-PRE");
  row(left("Exploration", "Course", "Term", "Gr"));
  row(left("Exploration"));
  section("New General Education Requirements - AU2026");
  row(left("Foundations", "Course", "Term", "Gr"));
  row(left("Quantitative", "MATH", "AU '26", "B+"));
  row(left(null, "1131 (5)"));
  assert.equal(detectPlanLayout(lines), "compact-audit");
  const { plan } = parsePlanLines(lines, "compact-audit");
  assert.equal(plan.auditMode, "planned");
  assert.equal(
    programRole(
      plan,
      plan.programs.find((p) => p.code === "DEMO-BS"),
    ),
    "intended",
  );
  assert.equal(
    programRole(
      plan,
      plan.programs.find((p) => p.code === "DEMO-PRE"),
    ),
    "declared",
  );
  const courses = plan.semesters.flatMap((s) => s.courses);
  assert.equal(courses.length, 3);
  assert.deepEqual(
    courses.map((c) => [
      c.subject,
      c.number,
      c.credits,
      c.status,
      c.term,
      c.bdpGrade,
    ]),
    [
      ["MATH", "1131", 5, "completed", "Autumn2026", "B+"],
      ["ENGLISH", "1110.01", 3, "in-progress", "Spring2027", undefined],
      ["BUSTECH", "3400", 1.5, "planned", "Spring2027", undefined],
    ],
  );
  assert.equal(
    plan.allocations.filter((a) => a.courseId === courses[0].id && a.confirmed)
      .length,
    2,
  );
  const status = (title) =>
    plan.requirements.find((r) => r.title === title)?.reportedStatus;
  assert.equal(status("ENGLISH 1110 Writing and Literacy"), "in-progress");
  assert.equal(status("CSE 1111"), "remaining");
  assert.equal(status("Region"), "planned");
  assert.equal(
    plan.requirements.find((r) => r.title === "Region").reportedTerm,
    "Autumn2027",
  );
  assert.doesNotMatch(
    JSON.stringify(genericRequirementTemplates(plan)),
    /reportedTerm|Autumn2027/,
  );
  assert.doesNotMatch(
    JSON.stringify(plan),
    /Private Example|1234567890|private@example/,
  );
});

test("official compact unmatched and examination credits do not satisfy the previous rule", () => {
  const { row, cell, lines, section, left } = fixture();
  section("Sample - UGRD - Pre Major", "- SAMPLE-PRE");
  row(cell(316, "Unmatched:", 10, "heading"));
  row(left("Sample Core", "Course", "Term", "Gr"));
  row(left("Sample Core"));
  section(
    "Civic Literacy - State of Ohio Requirement for",
    "Students Graduating Spring 2030 or Later",
  );
  row(left("Civic Literacy", "Course", "Term", "Gr"));
  row(left("Civic Literacy", "TEST 1300", "SP '27"));
  row(left(null, "(3) (In"));
  row(left(null, "Progress)"));
  section("Unmatched courses");
  row(left("Unmatched Courses", "Course", "Term", "Gr"));
  row(left("Unmatched Courses", "EXAM", "AU '26", "EM"));
  row(left(null, "1000 (4)"));
  row(left("Unmatched Courses", "MORE 3000", "AU '26", "KA"));
  row(left(null, "(2)"));
  const { plan } = parsePlanLines(lines, "compact-audit");
  assert.equal(plan.auditMode, "official");
  assert.equal(plan.programs.length, 2);
  assert.equal(programRole(plan, plan.programs[0]), "declared");
  assert.match(plan.programs[1].title, /Spring 2030 or Later/);
  assert.equal(
    plan.semesters.find((s) => s.creditOrigin === "exam")?.courses[0].credits,
    4,
  );
  assert.equal(
    plan.semesters.find((s) => s.creditOrigin === "transfer")?.courses[0]
      .credits,
    2,
  );
  assert.equal(plan.allocations.length, 1);
  assert.equal(
    plan.allocations[0].courseId,
    plan.semesters.find((s) => !s.creditOrigin).courses[0].id,
  );
  assert.ok(plan.requirements.every((r) => !r.title?.includes("Unmatched")));
});

test("compact repeated table headings preserve a cross-page course and independent blanks", () => {
  const { row, cell, lines, section, left } = fixture();
  section("Example - BS - TEST-BS");
  row(cell(40, "Planned:", 10, "heading"));
  row(left("Core", "Course", "Term", "Gr"));
  row(left("Course A", "SAMPLE", "SU '27"));
  section();
  row(left("Core", "Course", "Term", "Gr"));
  row(left(null, "3200 (2)"));
  row(left("Required Courses › DEMO 1010"));
  row(left("Required Courses › DEMO 1120"));
  row(left("GPA", "Course", "Term", "Gr"));
  row(left("GPA", "satisfied"));
  const { plan } = parsePlanLines(lines, "compact-audit");
  assert.equal(plan.requirements.filter((r) => r.title === "Core").length, 1);
  assert.deepEqual(
    plan.requirements
      .filter((r) => r.title?.startsWith("Required Courses"))
      .map((r) => r.title),
    ["Required Courses › DEMO 1010", "Required Courses › DEMO 1120"],
  );
  assert.equal(
    plan.requirements.find((r) => r.title === "GPA")?.reportedStatus,
    "completed",
  );
  assert.equal(plan.semesters[0].courses.length, 1);
  assert.equal(plan.semesters[0].courses[0].term, "Summer2027");
  assert.equal(plan.semesters[0].courses[0].credits, 2);
});

test("compact extraction rejects text-only lists and unrecognized panel structures", () => {
  assert.equal(compactRows([{ text: "Test Course Term Gr", page: 1 }]), null);
  const { row, left, lines, section } = fixture();
  section("Unknown list");
  row(left("Core", "Course", "Term", "Gr"));
  row(left("Unverified", "DEMO 1000 (3)", "SP '27", "A"));
  assert.equal(compactRows(lines), null);
});

test("compact headers tolerate minor coordinate drift and keep blank electives separate", () => {
  const { row, left, cell, lines, section } = fixture();
  section("Sample - BS - SAMPLE-BS");
  row(cell(40, "Planned:", 10, "heading"));
  row(left("Degree", "Course", "Term", "Gr"));
  const code = left("Required Courses › TEST 1844");
  code[0].width = 132;
  row(code);
  row(left("Other Electives (0"));
  row(left("planned hours)"));
  row(left("Advanced Topics", "TEST 1564", "AU '27"));
  // The private summary cells share a baseline with a course continuation.
  row(cell(128, "private@example.org", 10), left(null, "(3)"));
  section();
  const heading = left("Degree", "Course", "Term", "Gr");
  heading[0].x += 0.2;
  row(heading);
  row(left("Other Electives (0"));
  row(left("planned hours)"));
  const normalized = compactRows(lines);
  assert.equal(
    normalized.filter((r) => r.text.startsWith("---- Other Electives")).length,
    2,
  );
  assert.equal(
    normalized.filter((r) => r.text.includes("PLANNED FOR")).length,
    1,
  );
  assert.doesNotMatch(JSON.stringify(normalized), /private@example|1234567890/);
});

test("standard and expanded placeholders preserve a single dated requirement without a course enrollment", () => {
  const lines = (...texts) => texts.map((text) => ({ page: 1, text }));
  const standard = parsePlanLines(
    lines(
      "Example - BS - TEST-BS",
      "-- Writing (through placeholder) Spring '28",
    ),
    "standard-audit",
  ).plan;
  assert.equal(standard.requirements[0].reportedTerm, "Spring2028");
  const { row, cell, lines: source, section } = fixture();
  section();
  row(cell(40, "Courses Progress", 10));
  row(cell(50, "Example - BS - TEST-BS", 10, "bold"));
  row(cell(87, "Writing", 8, "bold"));
  row(cell(95, "Take at least 1 course that matches the following:"));
  row(cell(98, "Placeholder: Writing 3 HOURS PLANNED FOR SUMMER '28"));
  const expanded = parsePlanLines(source, "expanded-audit").plan;
  assert.equal(expanded.requirements[0].reportedTerm, "Summer2028");
  for (const plan of [standard, expanded]) {
    assert.equal(plan.allocations.length, 0);
    assert.doesNotMatch(
      JSON.stringify(genericRequirementTemplates(plan)),
      /reportedTerm|Spring2028|Summer2028/,
    );
  }
});

test("degree hours and residency thresholds are consistent across audit layouts", () => {
  const headings = [
    "121 Total Degree Hours",
    "Business Degree Requirement: A Minimum of 30 Semester Hours of Applicable Courses",
    "Ohio State Residency Requirement - 30 Hours",
    "Statistics (3 planned hours)",
  ];
  const title = "Sample - BS - TEST-BS";
  const { row, left, lines, section } = fixture();
  section(title);
  for (const h of headings) {
    row(left(h, "Course", "Term", "Gr"));
    row(left(h));
  }
  const text = (text) => ({ page: 1, text });
  const heading = (text) => ({
    page: 1,
    text,
    cells: [{ x: 70, text, height: 8, font: "bold" }],
  });
  const standard = [
    text(title),
    ...headings.map((h) => text("-- " + h + " (Courses: (1 remaining))")),
  ];
  const expanded = [
    text("Courses Progress"),
    heading(title),
    ...headings.map(heading),
  ];
  for (const [data, mode] of [
    [lines, "compact-audit"],
    [standard, "standard-audit"],
    [expanded, "expanded-audit"],
  ]) {
    const { plan } = parsePlanLines(data, mode);
    assert.deepEqual(
      plan.requirements.map((r) => r.minimumCredits),
      [121, 30, 30, null],
      mode,
    );
  }
});
