import test from "node:test";
import assert from "node:assert/strict";
import {
  detectPlanLayout,
  parsePlanLines,
} from "../../src/lib/planning/parser.ts";
import { importPlanningFiles } from "../../src/lib/planning/batch-import.ts";
import { boardCourses } from "../../src/lib/planning/workspace.ts";
import { mergeSnapshots } from "../../src/lib/planning/snapshots.ts";
import { replaceImportedReports } from "../../src/lib/planning/reimport.ts";
import { planSchema } from "../../src/lib/planning/model.ts";
import {
  displayResultPlan,
  resultPlan,
} from "../../src/lib/planning/course-results.ts";
import { registeredCourses } from "../../src/lib/calendar/timetable.ts";

const parse = (source, ...values) =>
  parsePlanLines(
    values.map((text) => ({ text, page: 1 })),
    source,
  ).plan;
const student = (...lines) => parse("student-plan", ...lines);
const term = (...lines) => student("Autumn 2026", "Columbus", ...lines);
const courses = (plan) => plan.semesters.flatMap((s) => s.courses);
const statuses = (plan) => courses(plan).map((c) => c.status);
const batch = (existing, ...plans) =>
  importPlanningFiles(
    plans.map((plan) => ({ name: "example.pdf", size: 120, plan })),
    {
      existing,
      replace: false,
      extract: async (file) => file.plan,
      signal: new AbortController().signal,
    },
  );
const a = "CSE 1223",
  b = "CSE 2123",
  c = "CSE 2221";
test("export columns and footer dates drive the complete refresh, duplicate and stale sequence", async () => {
  const row = (...items) => ({
    page: 1,
    text: items.map(([, text]) => text).join(" "),
    cells: items.map(([x, text]) => ({ x, text, font: "body", height: 7 })),
  });
  const sample = (date, status, grade) => {
    const lines = [
      row([40, "Autumn 2026 - 3 hours attempted"]),
      row(
        [40, "Course or Activity"],
        [300, "Hours"],
        [350, "Grade"],
        [405, "Status"],
      ),
      row(
        [40, "TEST 1234 Example subject"],
        [300, "3"],
        [350, grade],
        [405, status],
      ),
      row([40, date + ", 11:40 am 1 of 1"]),
    ];
    return parsePlanLines(lines, detectPlanLayout(lines)).plan;
  };
  const initial = sample("11-20-2026", "Registered", ""),
    latest = sample("12-21-2026", "Taken", "B+");
  const result = await batch(initial, latest, latest, initial);
  assert.deepEqual(
    [result.imported, result.updated, result.unchanged, result.stale],
    [1, 1, 1, 1],
  );
  assert.deepEqual(statuses(result.plan), ["completed"]);
  assert.equal(courses(result.plan)[0].bdpGrade, "B+");
  assert.equal(result.plan.documents[0].asOf, "2026-12-21");
});

function dated(plan, asOf) {
  plan.documents[0].asOf = asOf;
  return plan;
}

test("the report date guards against older PDFs even when they contain a conflicting final mark", async () => {
  const saved = dated(term(a + " 3h Completed A"), "2026-11-30");
  const older = dated(
    term(a + " 3h Grade: E", b + " 3h Registered"),
    "2026-11-27",
  );
  const result = await batch(saved, older);
  assert.equal(result.stale, 1);
  assert.equal(result.plan, saved);
  const corrected = dated(term(a + " 3h Grade: E"), "2026-12-01");
  const newer = await batch(saved, corrected);
  assert.equal(newer.updated, 1);
  assert.equal(newer.plan.documents[0].asOf, "2026-12-01");
  assert.equal(courses(newer.plan)[0].bdpGrade, "E");
  assert.equal(
    planSchema.safeParse(dated(term(a + " 3h Planned"), "2026-02-29")).success,
    false,
  );
  assert.equal(
    planSchema.safeParse(dated(term(a + " 3h Planned"), "2026-01-01 Name"))
      .success,
    false,
  );
});

test("distinct transfer transcripts coexist with each other and the student plan, duplicates are inert", async () => {
  const transfer = (code) => {
    const p = student("Transfer Credits", code + " 3h KA");
    p.documents[0].transferTranscript = true;
    return p;
  };
  const initial = term(a + " 3h Registered");
  const result = await batch(
    initial,
    transfer(b),
    transfer(c),
    transfer(b),
    term(a + " 3h Completed B"),
  );
  assert.equal(result.imported, 3);
  assert.equal(result.unchanged, 1);
  assert.equal(result.plan.documents.length, 3);
  assert.equal(
    result.plan.documents.filter((d) => d.transferTranscript).length,
    2,
  );
  assert.deepEqual(
    courses(result.plan)
      .map((row) => row.bdpGrade)
      .sort(),
    ["B", "KA", "KA"],
  );
  assert.deepEqual(result.plan.semesters.map((s) => s.creditOrigin).sort(), [
    "institutional",
    "transfer",
    "transfer",
  ]);
});

test("a PDF refresh counts an enrollment once and preserves choices, annotations and the other plan", async () => {
  const plan = term(a + " 3h Planned", b + " 3h Registered", c + " 3h Planned");
  plan.schedule.sectionChoices = { Autumn2026: { [a]: ["12345"] } };
  const result = { grade: "B+", term: "Autumn2026", hours: 3 };
  courses(plan)[1].personalResult = result;
  courses(plan)[2].userStatus = "registered";
  const other = term(a + " 3h Completed A");
  plan.scenarios = [{ id: "other", title: "Other", plan: other }];
  const saved = structuredClone(plan);
  const newer = term(
    c + " 3h Planned",
    b + " 3h Completed B",
    a + " (0010) 3h Registered",
  );
  const next = await batch(plan, newer, newer);
  assert.equal(next.updated, 2);
  assert.equal(next.imported, 1);
  assert.equal(next.unchanged, 1);
  assert.deepEqual(statuses(next.plan), [
    "planned",
    "completed",
    "in-progress",
  ]);
  assert.equal(courses(next.plan)[0].userStatus, "registered");
  assert.deepEqual(courses(next.plan)[1].personalResult, result);
  assert.equal(courses(next.plan)[1].bdpGrade, "B");
  assert.deepEqual(
    next.plan.schedule.sectionChoices,
    plan.schedule.sectionChoices,
  );
  assert.deepEqual(next.plan.scenarios, planSchema.parse(plan).scenarios);
  assert.deepEqual(plan, saved);
});

test("an identical PDF keeps reviewed state, report IDs and hidden courses, even for indistinguishable rows", async () => {
  const pdf = student(
    "Spring 2027",
    a + " 3h Planned",
    "Spring 2027",
    a + " 3h Planned",
    b + " 3h Planned",
  );
  const saved = structuredClone(pdf);
  saved.reviewed = true;
  saved.schedule.hiddenUnassignedIds = [courses(saved)[0].id];
  courses(saved)[2].userStatus = "registered";
  const result = await batch(saved, pdf);
  assert.equal(result.unchanged, 1);
  assert.equal(result.imported, 0);
  assert.equal(result.plan, saved);
  assert.equal(replaceImportedReports(saved, pdf), saved);
});

test("an older export cannot silently re-register a completed or failed attempt", async () => {
  const plan = term(a + " 3h Completed A", b + " 3h Grade: E");
  plan.reviewed = true;
  const result = await batch(
    plan,
    term(a + " 3h Registered", b + " 3h Planned"),
  );
  assert.equal(result.stale, 1);
  assert.equal(result.imported, 0);
  assert.equal(result.plan, plan);
  assert.deepEqual(statuses(result.plan), ["completed", "failed"]);
});

test("a mixed refresh updates only the correct retake and keeps posted grades and external awards", async () => {
  const plan = student(
    "Spring 2026",
    a + " 3h Grade: E",
    "Autumn 2026",
    a + " Repeat 3h Registered",
    "Transfer Credits",
    b + " 3h KA",
    "Exam Credits",
    c + " 3h EM",
  );
  const pdf = student(
    "Spring 2026",
    a + " 3h Registered",
    "Autumn 2026",
    a + " Repeat 3h Completed A",
  );
  const next = await batch(plan, pdf);
  assert.equal(next.updated, 1);
  assert.deepEqual(
    courses(next.plan).map((row) => row.bdpGrade),
    ["E", "A", "KA", "EM"],
  );
  assert.deepEqual(statuses(next.plan), [
    "failed",
    "completed",
    "completed",
    "completed",
  ]);
  assert.equal(
    boardCourses(next.plan).filter((r) => r.term === "credit").length,
    2,
  );
  const again = await batch(next.plan, pdf);
  assert.equal(again.imported, 0);
  assert.equal(again.unchanged, 1);
  assert.equal(again.plan, next.plan);
});

test("new student-plan headers do not split a matching registration or its private result", async () => {
  const plan = student(
    "Program: TEST-BA",
    "Autumn 2026",
    a + " 3h Registered",
    b + " 3h Planned",
  );
  courses(plan)[0].personalResult = { term: "Autumn2026", grade: "A-" };
  const id = courses(plan)[1].id;
  plan.schedule.hiddenUnassignedIds = [id];
  const pdf = student(
    "Program: TEST-BA",
    "Program: GE",
    "Autumn 2026",
    a + " 3h Completed A",
    b + " 3h Planned",
  );
  const result = await batch(plan, pdf);
  assert.equal(result.updated, 1);
  assert.equal(result.plan.documents.length, 1);
  assert.deepEqual(statuses(result.plan), ["completed", "planned"]);
  assert.equal(courses(result.plan)[0].personalResult.grade, "A-");
  assert.equal(courses(result.plan)[1].id, id);
  assert.deepEqual(result.plan.schedule.hiddenUnassignedIds, [id]);
});

test("manual entries are never rewritten as BDP evidence, even when their course codes overlap", async () => {
  const manual = term(a + " 3h Planned", b + " 3h Planned");
  manual.documents[0].source = "manual";
  courses(manual)[0].personalResult = { term: "Autumn2026", grade: "C" };
  const existing = mergeSnapshots(manual, term(a + " 3h Registered"));
  const next = await batch(
    existing,
    term(a + " 3h Completed B", b + " 3h Registered"),
  );
  assert.equal(next.updated, 1);
  assert.deepEqual(next.plan.semesters[0], existing.semesters[0]);
  assert.deepEqual(statuses(next.plan), [
    "planned",
    "planned",
    "completed",
    "in-progress",
  ]);
});

test("different PDFs describing a single dated attempt expose the latest status without overwriting either source", async () => {
  const plan = term(a + " 3h Registered", b + " 3h Planned");
  const pdf = parse(
    "expanded-audit",
    "Program: TEST-BA",
    "Requirement 1: Theory",
    a + " 3 HOURS TAKEN IN AUTUMN '26",
    "Requirement 2: Lab",
    b + " 3 HOURS CURRENTLY TAKING IN AUTUMN '26",
  );
  const { plan: next, updated } = await batch(plan, pdf);
  assert.equal(updated, 2);
  assert.equal(next.documents.length, 2);
  assert.deepEqual(statuses(next), [
    "in-progress",
    "planned",
    "completed",
    "in-progress",
  ]);
  assert.deepEqual(statuses(resultPlan(next)), statuses(next));
  assert.deepEqual(statuses(displayResultPlan(next)), [
    "completed",
    "in-progress",
    "completed",
    "in-progress",
  ]);
  assert.ok(!courses(displayResultPlan(next)).some((c) => c.bdpGrade));
  assert.deepEqual(
    registeredCourses(next, "Autumn2026").map((s) => s.code),
    [b],
  );
});

test("an incomplete student plan cannot erase a posted grade, and a stale subset is inert", async () => {
  const initial = student(
    "Spring 2026",
    a + " 3h Completed A",
    "Autumn 2026",
    b + " 3h Registered",
  );
  const earlier = await batch(
    initial,
    student("Spring 2026", a + " 3h Completed A"),
  );
  assert.equal(earlier.stale, 1);
  assert.equal(earlier.plan, initial);
  const partial = await batch(
    initial,
    student("Autumn 2026", b + " 3h Completed B"),
  );
  assert.equal(partial.updated, 1);
  assert.deepEqual(
    courses(partial.plan)
      .map((c) => c.bdpGrade)
      .sort(),
    ["A", "B"],
  );
  assert.equal(
    courses(partial.plan).find((c) => c.bdpGrade === "A").page,
    null,
  );
  assert.equal(
    (await batch(partial.plan, student("Autumn 2026", b + " 3h Completed B")))
      .unchanged,
    1,
  );
});

test("separate dated attempts, different campuses and manual entries never cross-update without a grade", async () => {
  const audit = parse(
    "expanded-audit",
    "Program: TEST-BA",
    "Requirement 1: Theory",
    a + " 3 HOURS TAKEN IN AUTUMN '26",
  );
  const manual = term(a + " 3h Registered");
  manual.documents[0].source = "manual";
  const elsewhere = structuredClone(audit);
  elsewhere.semesters[0].campus = "MNS";
  for (const [base, pdf] of [
    [manual, audit],
    [term(a + " 3h Registered"), elsewhere],
    [student("Spring 2027", a + " 3h Registered"), audit],
  ]) {
    const result = await batch(base, pdf);
    assert.equal(result.updated, 0);
    assert.deepEqual(statuses(displayResultPlan(result.plan)), [
      "in-progress",
      "completed",
    ]);
  }
});

test("undated progress does not claim another PDF's generation date", async () => {
  const older = dated(term(a + " 3h Planned"), "2026-09-05");
  const result = await batch(older, term(a + " 3h Registered"));
  assert.equal(result.updated, 1);
  assert.equal(result.plan.documents[0].asOf, undefined);
});

test("ambiguous copies in restored JSON do not cause the deletion of both source reports", async () => {
  const one = term(a + " 3h Completed A");
  const two = term(b + " 3h Registered");
  const saved = mergeSnapshots(one, two);
  const reimport = await batch(saved, two);
  assert.equal(reimport.unchanged, 1);
  assert.equal(reimport.plan, saved);
  const update = await batch(saved, term(b + " 3h Completed B"));
  assert.equal(update.updated, 1);
  assert.equal(update.plan.documents.length, 2);
  assert.deepEqual(
    courses(update.plan)
      .map((c) => c.bdpGrade)
      .sort(),
    ["A", "B"],
  );
});

test("toggling the Student Profile column cannot duplicate slots or erase program metadata", async () => {
  const items = [
    "Autumn 2026",
    a + " 3h Completed A",
    b + " 3h Planned",
    "Placeholder: Writing 3h Planned",
  ];
  const full = student("Program: TEST-BA", ...items);
  const minimal = student(...items);
  for (const [first, second] of [
    [full, minimal],
    [minimal, full],
  ]) {
    const actual = (await batch(first, second)).plan;
    assert.equal(actual.documents.length, 1);
    assert.equal(actual.programs[0].code, "TEST-BA");
    assert.equal(
      courses(actual).filter((c) => c.kind === "placeholder").length,
      1,
    );
    const again = await batch(actual, full, minimal);
    assert.equal(again.imported, 0);
  }
});
test("a condensed audit cannot replace full constraints when the attendance evidence is identical", async () => {
  const base = [
    "Program: TEST-BA",
    "Requirement 1: Choose 1 course",
    a + " 3h TAKEN IN AUTUMN '26 A",
  ];
  const full = parse(
    "expanded-audit",
    ...base,
    "Requirement 2: Minimum 4 credits",
  );
  const short = parse("expanded-audit", ...base);
  const result = await batch(full, short);
  assert.equal(result.plan.requirements.length, 2);
  assert.equal(result.imported, 0);
  const changed = await batch(
    full,
    parse(
      "expanded-audit",
      ...base.slice(0, 2),
      a + " 3h TAKEN IN AUTUMN '26 B",
    ),
  );
  assert.equal(courses(changed.plan)[0].bdpGrade, "B");
});
