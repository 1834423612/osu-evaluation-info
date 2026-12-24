import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
const lines = (...text) => text.map((text) => ({ text, page: 1 }));
test("synthetic plan preserves unknown credits and reported semester total", () => {
  const { plan } = parsePlanLines(
    lines(
      "Student Name: PRIVATE 1234",
      "Spring 2027 13h",
      "CSE 2111 3h Planned",
      ...Array(4).fill("Placeholder - Planned"),
    ),
    "student-plan",
  );
  assert.equal(plan.semesters[0].reportedCredits, 13);
  assert.equal(plan.semesters[0].courses.length, 5);
  assert.equal(plan.semesters[0].courses[1].credits, null);
  assert.equal(plan.reviewed, false);
  assert.doesNotMatch(JSON.stringify(plan), /PRIVATE/);
});
test("placeholder can have a course code; planned is not registration evidence", () => {
  const { plan } = parsePlanLines(
    lines("ECON 2001 Placeholder Planned Registered"),
    "student-plan",
  );
  assert.equal(plan.semesters[0].courses[0].kind, "placeholder");
  assert.equal(plan.semesters[0].courses[0].status, "planned");
});
test("audits do not assign ambiguous terms or double count requirement occurrences", () => {
  const { plan, warnings } = parsePlanLines(
    lines(
      "Autumn 2026",
      "CSE 2111 3h",
      "CSE 2111 3h",
      "Applied Version AU2017",
      "Catalog Term Autumn2026",
    ),
    "compact-audit",
  );
  assert.equal(plan.semesters[0].term, null);
  assert.equal(plan.semesters[0].courses.length, 1);
  assert.equal(plan.appliedVersion, "AU2017");
  assert.equal(plan.catalogTerm, "Autumn2026");
  assert.ok(warnings.includes("limited"));
});
test("conflicting versions remain unknown and unknown format is empty", () => {
  assert.equal(
    parsePlanLines(
      lines("Applied Version AU2017", "Applied Version AU2022"),
      "expanded-audit",
    ).plan.appliedVersion,
    null,
  );
  assert.ok(
    parsePlanLines(
      lines("unrecognized output"),
      "student-plan",
    ).warnings.includes("empty"),
  );
});

test("browser print cannot silently inherit export semester order", () => {
  const { plan } = parsePlanLines(
    lines("Spring 2027 13h", "CSE 2111 3h"),
    "student-plan",
    "browser-print",
  );
  assert.equal(plan.pdfOrigin, "browser-print");
  assert.equal(plan.semesters[0].term, null);
});

test("oversized candidate sets fail rather than silently truncate", () => {
  assert.throws(
    () =>
      parsePlanLines(
        lines(...Array(1001).fill("Placeholder -")),
        "student-plan",
      ),
    /courses:1001/,
  );
});

test("honors suffixes never become credits and metadata can include spaces", () => {
  const { plan } = parsePlanLines(
    lines(
      "MATH 2999H 120 hours required",
      "Applied Version: AU 2022",
      "Catalog Term: Autumn 2028 (GEN)",
    ),
    "expanded-audit",
  );
  assert.equal(plan.semesters[0].courses[0].credits, null);
  assert.equal(plan.semesters[0].courses[0].number, "2999H");
  assert.equal(plan.appliedVersion, "AU2022");
  assert.equal(plan.catalogTerm, "Autumn2028");
});
test("student plan table credits require a header and unknown placeholders stay unknown", () => {
  const { plan } = parsePlanLines(
    [
      { text: "Autumn 2028 - 15 hours attempted", page: 1 },
      {
        text: "Course Credits Status",
        page: 1,
        cells: [
          { text: "Course", x: 20 },
          { text: "Credits", x: 300 },
          { text: "Status", x: 400 },
        ],
      },
      {
        text: "MATH 2999H 4 Planned",
        page: 1,
        cells: [
          { text: "MATH 2999H", x: 20 },
          { text: "4", x: 300 },
          { text: "Planned", x: 400 },
        ],
      },
      {
        text: "ECON 2999 Placeholder - Planned",
        page: 1,
        cells: [
          { text: "ECON 2999 Placeholder", x: 20 },
          { text: "-", x: 300 },
          { text: "Planned", x: 400 },
        ],
      },
      { text: "Transfer Credits", page: 1 },
      { text: "CHEM 2999 4", page: 1 },
    ],
    "student-plan",
  );
  assert.equal(plan.semesters[0].term, "Autumn2028");
  assert.equal(plan.semesters[0].reportedCredits, 15);
  assert.equal(plan.semesters[0].courses[0].credits, 4);
  assert.equal(plan.semesters[0].courses[1].credits, null);
  assert.equal(plan.semesters[1].term, null);
  assert.equal(plan.semesters[1].creditOrigin, "transfer");
  assert.equal(plan.semesters[1].courses[0].credits, null);
});

test("report grades stay on one dated attempt and never become course titles", () => {
  for (const [suffix, grade, status] of [
    ["3h Completed A-", "A-", "completed"],
    ["(0010) 3 B+", "B+", "completed"],
    ["3 hours Grade: C", "C", "completed"],
    ["3 hours TAKEN IN SPRING 2026 E", "E", "failed"],
    ["3h Grade: EN", "EN", "failed"],
    ["3h Withdrawn W", "W", "withdrawn"],
    ["3h Completed IX", "IX", "unknown"],
    ["3h Completed NG", "NG", "unknown"],
    ["3h Completed P", "P", "unknown"],
    ["3h Completed R", "R", "unknown"],
    ["3h Completed F", undefined, "failed"],
  ]) {
    const p = parsePlanLines(
      lines("Spring 2026", "CSE 1223 Java " + suffix),
      "student-plan",
    ).plan;
    const rows = p.semesters.flatMap((s) => s.courses);
    assert.equal(rows.length, 1, suffix);
    assert.equal(rows[0].bdpGrade, grade, suffix);
    assert.equal(rows[0].status, status, suffix);
    assert.equal(rows[0].title, "Java", suffix);
  }
});

test("grade cells use the report column, with no inference from a stray title or another semester", () => {
  const row = (first, hours, grade) => ({
    page: 1,
    text: [first, hours, grade].join(" "),
    cells: [
      { x: 10, text: first },
      { x: 300, text: hours },
      { x: 402, text: grade },
    ],
  });
  const plan = parsePlanLines(
    [
      ...lines("Spring 2026"),
      row("Course or Activity", "Credits", "Grade"),
      row("CSE 1223 Java", "3", "A-"),
      row("ART 2240 Studio A", "3", "Planned"),
      ...lines("Autumn 2026"),
      row("CSE 2123 Data Structures", "", "A"),
    ],
    "student-plan",
  ).plan;
  const courses = plan.semesters.flatMap((s) => s.courses);
  assert.equal(courses[0].title, "Java");
  assert.deepEqual(
    courses.map((c) => [c.bdpGrade, c.status]),
    [
      ["A-", "completed"],
      [undefined, "planned"],
      [undefined, "unknown"],
    ],
  );
});

test("an academic threshold, option, unearned entry or title is never a printed grade", () => {
  for (const value of [
    "CSE 1223 minimum grade: C",
    "CSE 1223 3h required grade: A-",
    "CSE 1223 (3 hours) min grade: E",
    "CSE 1223 3h Grade: C or better",
    "CSE 1223 3h Planned Grade: B",
    "CSE 1223 3h Pending KA",
    "CSE 1223 or CSE 1222 3h Completed A",
    "CSE 1223 3h not completed A",
    "CSE 1223 3h Placeholder A",
    "CSE 1223 Option A",
    "CSE 1223 Linear Algebra I",
  ]) {
    const p = parsePlanLines(lines("Spring 2026", value), "student-plan").plan;
    for (const course of p.semesters[0].courses) {
      assert.equal(course.bdpGrade, undefined, value);
      assert.ok(!["completed", "failed"].includes(course.status), value);
    }
  }
});

test("audit grades survive wrapped rows, conflicting grades remain unresolved", () => {
  const p = parsePlanLines(
    lines(
      "Program: TEST-BA",
      "Requirement 1: Choose 1 course",
      "-- Writing (through ENGLISH 1110.01 Composition Autumn '28 A-",
      "(3 hours))",
      "CSE 1223 3 HOURS TAKEN IN SPRING 2026 A-",
      "CSE 1223 3 HOURS TAKEN IN SPRING 2026 B",
      "CSE 1223 3 HOURS TAKEN IN SPRING 2026 A-",
    ),
    "standard-audit",
  ).plan;
  const courses = p.semesters.flatMap((s) => s.courses);
  assert.deepEqual(
    courses.map((c) => [c.subject, c.term, c.status, c.bdpGrade]),
    [
      ["ENGLISH", "Autumn2028", "completed", "A-"],
      ["CSE", "Spring2026", "completed", undefined],
    ],
  );
});

test("automatic templates exclude transcript rows, semester names and historic grade-bearing labels", async () => {
  const { genericRequirementTemplates } =
    await import("../../src/lib/planning/generic-template.ts");
  for (const source of ["standard-audit", "compact-audit", "expanded-audit"]) {
    const p = parsePlanLines(
      lines(
        "Program: TEST-BA",
        "Requirement 1: Choose 1 course",
        "CSE 1223 3h Completed A-",
        "CSE 1223 3 HOURS TAKEN IN SPRING 2026 A-",
        "MATH 1151",
      ),
      source,
    ).plan;
    assert.ok(
      !p.semesters
        .flatMap((s) => s.courses)
        .some((c) => c.subject === "SPRING"),
    );
    assert.ok(!p.requirements.some((r) => r.title?.includes("A-")));
    const serialized = JSON.stringify(genericRequirementTemplates(p));
    assert.match(serialized, /1151/);
    assert.doesNotMatch(
      serialized,
      /1223|SPRING|2026|A-|Completed|TAKEN IN|bdpGrade/,
    );
    p.requirements.push({
      ...p.requirements[0],
      id: "legacy",
      title: "CSE 1223 3 HOURS TAKEN IN SPRING 2026 B+",
      alternatives: [
        { subject: "SPRING", number: "2026", evidenceRole: "option" },
        { subject: "CSE", number: "1223", evidenceRole: "option" },
      ],
    });
    assert.doesNotMatch(
      JSON.stringify(genericRequirementTemplates(p)),
      /1223|SPRING|2026|B\+|TAKEN IN/,
    );
  }
});

test("the parser preserves genuine course-name suffixes, incomplete marks and awarded credit origins", () => {
  const { plan } = parsePlanLines(
    lines(
      "Autumn 2026",
      "CSE 2221 Software I 3h Completed A-",
      "MATH 1131 Calculus 5h Grade: I",
      "ECON 2002 Macroeconomics (0010) 3 F",
      "Transfer Credits",
      "ART 2300 Studio 3h Grade: A",
      "ENGLISH 1110.01 Writing 3h KA",
    ),
    "student-plan",
  );
  const [software, math, econ, studio, writing] = plan.semesters.flatMap(
    (s) => s.courses,
  );
  assert.equal(software.title, "Software I");
  assert.equal(math.bdpGrade, "I");
  assert.equal(math.status, "unknown");
  assert.equal(econ.status, "failed");
  assert.equal(econ.bdpGrade, undefined);
  assert.equal(studio.status, "unknown");
  assert.equal(writing.bdpGrade, "KA");
  const audit = parsePlanLines(
    lines(
      "ART 2300 Studio AUTUMN 2026 EM (3 hours)",
      "ENGLISH 1110.01 Writing AUTUMN 2026 K (3 hours)",
    ),
    "compact-audit",
  ).plan;
  assert.equal(
    audit.semesters.find((s) => s.creditOrigin === "exam")?.courses[0].subject,
    "ART",
  );
  assert.equal(
    audit.semesters.find((s) => s.creditOrigin === "transfer")?.courses[0]
      .subject,
    "ENGLISH",
  );
});

test("historic template filtering keeps neutral requirements and omits bare marks", async () => {
  const { genericRequirementTemplates } =
    await import("../../src/lib/planning/generic-template.ts");
  const { plan } = parsePlanLines(
    lines("Program: TEST-BA", "Requirement 1: Choose 1 course", "CSE 2221"),
    "standard-audit",
  );
  const rule = plan.requirements[0];
  rule.title = "CSE 2221 Software I";
  plan.requirements.push({ ...rule, id: "grade", title: "B+" });
  const [template] = genericRequirementTemplates(plan);
  assert.ok(
    template?.requirements.some((r) => r.title === "CSE 2221 Software I"),
  );
  assert.doesNotMatch(JSON.stringify(template), /B\+/);
});

test("unverified status, academic grade requirements and conflicting provisional rows do not certify completion", () => {
  const { plan } = parsePlanLines(
    lines(
      "Program: TEST-BA",
      "Requirement 1: Choose 1 course",
      "CSE 1223 Grade: A-",
      "CSE 2123 3 HOURS TAKEN IN AUTUMN 2027 I",
      "CSE 2123 3 HOURS TAKEN IN AUTUMN 2027 A",
      "CSE 2123 3 HOURS TAKEN IN AUTUMN 2027 A",
      "ART 2300 Studio AUTUMN 2026 A- (3 hours)",
    ),
    "compact-audit",
  );
  const [rule, pending, art] = plan.semesters.flatMap((s) => s.courses);
  assert.equal(rule.status, "unknown");
  assert.equal(rule.bdpGrade, undefined);
  assert.equal(pending.status, "unknown");
  assert.equal(pending.bdpGrade, undefined);
  assert.equal(art.title, "Studio");
  assert.equal(art.bdpGrade, "A-");
});
