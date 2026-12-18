import { reconcilePlans } from "../../src/lib/planning/reconcile.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { replaceImportedReports } from "../../src/lib/planning/reimport.ts";
import { boardCourses } from "../../src/lib/planning/workspace.ts";
import { placeCourse } from "../../src/lib/planning/schedule.ts";
import { setCourseUserStatus } from "../../src/lib/planning/course-status.ts";
import { requirementProgress } from "../../src/lib/planning/snapshots.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { course, clause, fixture } from "./reference-fixtures.mjs";

const a = "CSE 1223",
  b = "CSE 2123",
  c = "CSE 2221";
const parse = (source, ...values) =>
  parsePlanLines(
    values.map((text) => ({ text, page: 1 })),
    source,
  ).plan;
const student = (...values) => parse("student-plan", ...values);
const solve = (plan) =>
  solveReference({
    ...fixture(
      { children: [c] },
      { [c]: { rules: [clause(course(a))] }, options: { count: 1 } },
    ),
    plan,
  });
test("transfer and exam headings do not promote unearned courses or non-final statuses", () => {
  for (const heading of ["Transfer Credits", "Exam Credits"]) {
    for (const suffix of [
      "3h Planned",
      "3h Registered",
      "3h Pending",
      "3h Pending KA",
      "3h Not Completed",
      "3h Not yet transferred",
      "3h In progress",
      "3h Incomplete",
      "3h",
      "3h Grade: F",
      "3h Withdrawn",
    ]) {
      const plan = student(heading, a + " " + suffix);
      const row = boardCourses(plan)[0];
      assert.notEqual(row.course.status, "completed", heading + " " + suffix);
      assert.equal(row.protectedRecord, true);
      assert.equal(solve(plan).priorCredits, 0);
      assert.equal(solve(plan).picks.length, 0);
    }
  }
  for (const [heading, suffix] of [
    ["Transfer Credits", "3h KA"],
    ["Transfer Credits", "3h Transferred"],
    ["Exam Credits", "3h EM"],
    ["Spring 2026", "3h Completed"],
  ]) {
    const plan = student(heading, a + " " + suffix);
    assert.equal(boardCourses(plan)[0].course.status, "completed");
    assert.equal(solve(plan).priorCredits, 3);
    assert.equal(solve(plan).picks[0].code, c);
  }
});
test("negation or multiple printed options cannot award attendance", () => {
  for (const line of [
    a + " 3h Not Completed",
    a + " 3h Not yet completed",
    a + " or " + b + " 3h Completed",
    a + " or 2123 3h Completed",
    a + " 3h Completed F",
    a + " / " + b + " 3h Registered",
    a + " 3h Completed " + b + " 3h Planned",
  ]) {
    const plan = student("Autumn 2026", line);
    assert.equal(solve(plan).picks.length, 0, line);
    assert.equal(solve(plan).priorCredits, 0);
  }
});
test("one observed attempt does not automatically satisfy another rule listing the same option", () => {
  const plan = parse(
    "expanded-audit",
    "Program: TEST-BA",
    "Requirement 1: Choose 1 course",
    a + " or " + b,
    "Requirement 2: Choose 1 course",
    a + " 3 hours Completed",
  );
  const [first, second] = plan.requirements;
  first.hierarchyReviewed = second.hierarchyReviewed = true;
  assert.notEqual(requirementProgress(plan, first.id).state, "satisfied");
  assert.equal(requirementProgress(plan, second.id).state, "satisfied");
});
const imported = (...codes) =>
  student("Spring 2027", ...codes.map((code) => code + " 3h Planned"));
const seed = (...codes) =>
  replaceImportedReports(emptyPlan(), imported(...codes));
const courseRows = (p) => p.semesters.flatMap((s) => s.courses);
const annotate = (p) => {
  const id = courseRows(p)[0].id;
  return placeCourse(
    setCourseUserStatus(p, id, "withdrawn-w"),
    id,
    "Autumn2027",
  );
};
test("reused import row ids follow the same enrollment, not its position in the refreshed report", () => {
  let p = annotate(seed(a, b));
  for (const incoming of [
    imported(b, a),
    imported(c, a, b),
    imported(a, b, c),
  ]) {
    p = replaceImportedReports(p, incoming);
    assert.equal(p.documents.length, 1);
    const rows = boardCourses(p);
    assert.deepEqual(
      rows
        .filter((r) => r.course.userStatus)
        .map((r) => [r.course.number, r.term]),
      [["1223", "Autumn2027"]],
    );
    assert.equal(
      rows.find((r) => r.course.number === "2123").term,
      "Spring2027",
    );
  }
  const changed = replaceImportedReports(p, imported(c, b));
  assert.ok(!courseRows(changed).some((c) => c.userStatus));
  assert.equal(changed.schedule.placements.length, 0);
});
test("do not copy an enrollment decision across terms, campuses, grade outcomes, or ambiguous repeated attempts", () => {
  const original = annotate(
    replaceImportedReports(
      emptyPlan(),
      student("Spring 2027", "Columbus", a + " 3h Planned"),
    ),
  );
  for (const incoming of [
    student("Spring 2027", "Mansfield", a + " 3h Planned"),
    student("Summer 2027", "Columbus", a + " 3h Planned"),
    student("Spring 2027", "Columbus", a + " 3h Completed"),
    student(
      "Spring 2027",
      "Columbus",
      a + " 3h Planned",
      "Spring 2027",
      "Columbus",
      a + " 3h Planned",
    ),
  ]) {
    const next = replaceImportedReports(original, incoming);
    assert.ok(!courseRows(next).some((c) => c.userStatus));
    assert.equal(next.schedule.placements.length, 0);
  }
});
const audit = (program, ...codes) =>
  parse(
    "expanded-audit",
    "Program: " + program,
    "Applied Version: AU2026",
    ...codes.flatMap((code, i) => [
      "Requirement " + (i + 1) + ": Choose 1 course",
      code,
    ]),
  );
test("matching report version labels alone do not replace another program", () => {
  const p = replaceImportedReports(emptyPlan(), audit("ONE-BA", a));
  const n = replaceImportedReports(p, audit("TWO-BA", b));
  assert.deepEqual(
    n.programs.map((v) => v.code),
    ["ONE-BA", "TWO-BA"],
  );
});
test("reordered sibling rules with identical titles retain only the matching academic option", () => {
  const p = replaceImportedReports(emptyPlan(), audit("ONE-BA", a, b));
  p.schedule.groups = [
    {
      id: "g",
      kind: "requirement",
      term: null,
      courseIds: [],
      requirementId: p.requirements[0].id,
    },
  ];
  const n = replaceImportedReports(planSchema.parse(p), audit("ONE-BA", b, a));
  const req = n.requirements.find(
    (r) => r.id === n.schedule.groups[0].requirementId,
  );
  assert.equal(req.alternatives[0].number, "1223");
  const ambiguous = replaceImportedReports(n, audit("ONE-BA", a, a));
  assert.ok(!ambiguous.schedule.groups?.length);
});

test("a concurrent edit follows the correct course after a reordered reimport", () => {
  for (const base of [imported(a, b), seed(a, b)]) {
    const remote = annotate(base);
    const local = replaceImportedReports(base, imported(b, a));
    for (const [left, right] of [
      [local, remote],
      [remote, local],
    ]) {
      const merged = reconcilePlans(base, left, right);
      assert.deepEqual(
        boardCourses(merged)
          .filter((r) => r.course.userStatus)
          .map((r) => [r.course.number, r.term]),
        [["1223", "Autumn2027"]],
      );
    }
  }
});
test("refreshing a report does not give a new enrollment a removed enrollment's group credits", () => {
  const base = seed(a, b);
  const [x, y] = courseRows(base);
  base.schedule.groups = [
    {
      id: "pair",
      kind: "alternatives",
      term: "Spring2027",
      courseIds: [x.id, y.id],
      selectedCourseId: x.id,
      credits: { [x.id]: 4, [y.id]: 3 },
    },
  ];
  const next = replaceImportedReports(base, imported(c, a));
  const group = next.schedule.groups[0];
  assert.deepEqual(group.courseIds, [courseRows(next)[1].id]);
  assert.equal(group.selectedCourseId, courseRows(next)[1].id);
  assert.deepEqual(group.credits, {});
});

test("the same code in a different source cannot inherit a removed annotation", () => {
  const plan = annotate(seed(a, b));
  const transcript = parse(
    "expanded-audit",
    "Program: TEST-BA",
    "Applied Version: AU2024",
    "Requirement 1: Choose 1 course",
    a + " 3 hours Completed",
  );
  const combined = replaceImportedReports(plan, transcript);
  const updated = replaceImportedReports(combined, imported(b));
  const found = courseRows(updated).filter((r) => r.number === "1223");
  assert.equal(found.length, 1);
  assert.equal(found[0].status, "completed");
  assert.equal(found[0].userStatus, undefined);
  assert.equal(updated.schedule.placements.length, 0);
});
test("the current report owns its observations, while distinct audit versions keep separate assignments", () => {
  const auditFor = (year, first, second) =>
    parse(
      "expanded-audit",
      "Program: TEST-BA",
      "Applied Version: AU" + year,
      "Requirement 1: Science",
      first + " 3 hours Completed",
      "Requirement 2: Elective",
      second + " 3 hours Completed",
    );
  const original = replaceImportedReports(emptyPlan(), auditFor("2024", a, b));
  const both = replaceImportedReports(original, auditFor("2025", a, b));
  const next = replaceImportedReports(both, auditFor("2024", b, a));
  assert.equal(next.programs.length, 2);
  for (const p of next.programs) {
    const science = next.requirements.find(
      (r) => r.programId === p.id && r.title === "Science",
    );
    const confirmed = next.allocations.filter(
      (a) => a.confirmed && a.requirementId === science.id,
    );
    assert.deepEqual(
      confirmed.map(
        (a) => courseRows(next).find((c) => c.id === a.courseId).number,
      ),
      [p.appliedVersion === "AU2024" ? "2123" : "1223"],
    );
  }
});
test("repeated attempts with different report terms stay attached to their own rule", () => {
  const plan = parse(
    "expanded-audit",
    "Program: TEST-BA",
    "Requirement 1: Choose 1 course",
    a + " 3 HOURS TAKEN IN AUTUMN '25",
    "Requirement 2: Choose 1 course",
    a + " 3 HOURS CURRENTLY TAKING IN AUTUMN '26",
  );
  for (const [index, rule] of plan.requirements.entries()) {
    const link = plan.allocations.find(
      (x) => x.confirmed && x.requirementId === rule.id,
    );
    const row = courseRows(plan).find((r) => r.id === link.courseId);
    assert.equal(row.term, ["Autumn2025", "Autumn2026"][index]);
  }
});

test("a refreshed attempt keeps the private result separately as the BDP status changes", () => {
  const result = { term: "Spring2027", campus: "COL", grade: "A-", hours: 3 };
  const p = student(
    "Spring 2027",
    "Columbus",
    a + " 3h In progress",
    b + " 3h Planned",
  );
  courseRows(p)[0].personalResult = result;
  const completed = student(
    "Spring 2027",
    "Columbus",
    b + " 3h Planned",
    a + " (0010) 3h Completed B+",
  );
  const n = replaceImportedReports(p, completed);
  const stored = courseRows(n).find((c) => c.number === "1223");
  assert.deepEqual(stored.personalResult, result);
  assert.equal(stored.status, "completed");
  assert.equal(stored.bdpGrade, "B+");
  assert.notEqual(stored.id, courseRows(p)[0].id);
  assert.equal(
    courseRows(n).find((c) => c.number === "2123").personalResult,
    undefined,
  );
  const failed = student("Spring 2027", "Columbus", a + " 3h Grade: E");
  const updated = replaceImportedReports(n, failed);
  assert.equal(courseRows(updated).length, 1);
  assert.deepEqual(courseRows(updated)[0].personalResult, result);
  assert.equal(courseRows(updated)[0].status, "failed");
  assert.equal(courseRows(updated)[0].bdpGrade, "E");
  const same = replaceImportedReports(updated, failed);
  assert.deepEqual(courseRows(same)[0].personalResult, result);
  assert.equal(courseRows(same)[0].id, courseRows(updated)[0].id);
});

test("a missing or ambiguous attempt preserves the note locally without attaching it to a different BDP attempt", () => {
  const p = student("Spring 2027", "Columbus", a + " (0010) 3h Completed A");
  const result = { term: "Spring2027", campus: "COL", grade: "A-", hours: 3 };
  courseRows(p)[0].personalResult = result;
  for (const fresh of [
    student("Spring 2027", "Columbus", b + " 3h In progress"),
    student("Spring 2027", "Columbus", a + " (0020) 3h Completed B"),
    student("Spring 2027", "Mansfield", a + " 3h Completed B"),
    student("Summer 2027", "Columbus", a + " 3h Completed B"),
    student(
      "Spring 2027",
      "Columbus",
      a + " 3h Completed B",
      "Spring 2027",
      "Columbus",
      a + " 3h Completed C",
    ),
  ]) {
    const n = replaceImportedReports(p, fresh);
    const again = replaceImportedReports(n, fresh);
    for (const plan of [n, again]) {
      const retained = courseRows(plan).filter((c) => c.personalResult);
      assert.equal(retained.length, 1);
      const [manual] = retained;
      assert.equal(
        plan.documents.find((doc) => doc.id === manual.documentId).source,
        "manual",
      );
      assert.equal(manual.status, "planned");
      assert.equal(manual.bdpGrade, undefined);
      assert.equal(manual.credits, null);
      assert.equal(manual.page, null);
      assert.deepEqual(manual.personalResult, result);
      assert.equal(manual.number, "1223");
    }
  }
});

test("refreshing a planned row preserves a result at the user's placement, never shifts it onto another term", () => {
  const p = seed(a);
  const id = courseRows(p)[0].id;
  const moved = placeCourse(p, id, "Autumn2027");
  const note = { term: "Autumn2027", grade: "B" };
  courseRows(moved)[0].personalResult = note;
  const unchanged = replaceImportedReports(moved, imported(a));
  assert.deepEqual(courseRows(unchanged)[0].personalResult, note);
  assert.equal(boardCourses(unchanged)[0].term, "Autumn2027");
  const fresh = student("Spring 2027", a + " 3h Completed A");
  const updated = replaceImportedReports(unchanged, fresh);
  const rows = courseRows(updated);
  assert.equal(rows.find((c) => c.bdpGrade === "A").personalResult, undefined);
  assert.deepEqual(rows.find((c) => c.personalResult)?.personalResult, note);
  assert.equal(updated.schedule.placements.length, 0);
});

test("a repeated attempt's note stays with its report term when the rows are reordered", () => {
  const p = student(
    "Spring 2027",
    a + " 3h Completed E",
    "Autumn 2027",
    a + " Repeat 3h Registered",
  );
  courseRows(p)[1].personalResult = { term: "Autumn2027", grade: "B" };
  const n = replaceImportedReports(
    p,
    student(
      "Autumn 2027",
      a + " Repeat 3h Completed B+",
      "Spring 2027",
      a + " 3h Completed E",
    ),
  );
  assert.deepEqual(
    courseRows(n).map((c) => [c.bdpGrade, c.personalResult?.grade]),
    [
      ["B+", "B"],
      ["E", undefined],
    ],
  );
});

test("a grade never follows the first of two same-term sections just because it appears first", () => {
  const previous = student("Spring 2027", a + " 3h Registered");
  courseRows(previous)[0].personalResult = { term: "Spring2027", grade: "A-" };
  const incoming = student(
    "Spring 2027",
    a + " (0010) 3h Completed A",
    a + " (0020) 3h Completed B",
  );
  const refreshed = replaceImportedReports(previous, incoming);
  assert.deepEqual(
    courseRows(refreshed)
      .filter((c) => c.section)
      .map((c) => [c.section, c.bdpGrade, c.personalResult]),
    [
      ["0010", "A", undefined],
      ["0020", "B", undefined],
    ],
  );
  assert.equal(courseRows(refreshed).find((c) => c.personalResult)?.page, null);
});

test("a detached note retains only enough attempt identity to prevent the next report merging unrelated sections", () => {
  const p = student("Spring 2027", a + " (0010) Session 1 3h Registered");
  courseRows(p)[0].personalResult = { term: "Spring2027", grade: "A-" };
  const n = replaceImportedReports(
    p,
    student("Spring 2027", a + " (0020) Session 2 3h Completed B+"),
  );
  const manual = courseRows(n).find((c) => c.personalResult);
  assert.deepEqual([manual.section, manual.session], ["0010", "1"]);
  assert.equal(
    boardCourses(n).find((r) => r.course.section === "0020")?.course
      .personalResult,
    undefined,
  );
});
