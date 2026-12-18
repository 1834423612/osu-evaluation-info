import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { courseEligibility } from "../../src/lib/planning/eligibility.ts";
test("a prerequisite planned in the target semester cannot unlock the higher course", () => {
  let i = 0;
  const plan = addPlanningCourse(
    emptyPlan(),
    { subject: "MATH", number: "1151" },
    "Spring2027",
    () => "synthetic-" + ++i,
  );
  const subjects = [{ code: "MATH", title: "Mathematics" }];
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Prereq: Math 1151.",
      "MATH",
      subjects,
    ),
    "blocked",
  );
  plan.semesters[0].courses[0].status = "completed";
  plan.semesters[0].term = "Autumn2026";
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Prereq: Math 1151.",
      "MATH",
      subjects,
    ),
    "eligible",
  );
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Prereq: Math 1151 and sophomore standing.",
      "MATH",
      subjects,
    ),
    "unknown",
  );
});
test("explicit higher-course ranges and OR placement preserve valid evidence without unlocking an exact successor", () => {
  let sequence = 0;
  const plan = addPlanningCourse(
      emptyPlan(),
      { subject: "MATH", number: "1131" },
      "Autumn2026",
      () => `range-${++sequence}`,
    ),
    subjects = [
      { code: "MATH", title: "Math" },
      { code: "CSE", title: "Computer Science and Engineering" },
    ];
  plan.semesters[0].courses[0].status = "in-progress";
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Prereq: Math 1130 or above, or Math Placement Level L.",
      "CSE",
      subjects,
    ),
    "conditional",
  );
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Prereq: Math 1151.",
      "MATH",
      subjects,
    ),
    "blocked",
  );
  plan.semesters[0].courses[0].status = "completed";
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Prereq: Math 1130 or above, or Math Placement Level L.",
      "CSE",
      subjects,
    ),
    "eligible",
  );
  assert.equal(
    courseEligibility(
      plan,
      "Spring2027",
      "Not open to students with credit for Math 1131.",
      "MATH",
      subjects,
    ),
    "blocked",
  );
});

test("course records alone never establish grade, consent or program restrictions", () => {
  let n = 0;
  const plan = addPlanningCourse(
    emptyPlan(),
    { subject: "CSE", number: "1223" },
    "Autumn2026",
    () => "test-" + ++n,
  );
  const item = plan.semesters[0].courses[0];
  const check = (text) =>
    courseEligibility(plan, "Spring2027", text, "CSE", [
      { code: "CSE", title: "Computer Science and Engineering" },
    ]);
  item.status = "completed";
  for (const clause of [
    "Prereq: CSE 1223 with a C- or better.",
    "Prereq: CSE 1223 and instructor consent.",
    "Prereq: CSE 1223, and enrollment in the Computer Science program.",
    "Prereq: CSE 1223 with a B+ or higher.",
    "Prereq: CSE 1223 with a C− or better.",
    "Prereq: CSE 1223 and approval of the department.",
    "Prereq: CSE 1223. Open only to students admitted to the major.",
    "Prereq: None. Instructor consent required.",
    "Consent of instructor required.",
  ])
    assert.equal(check(clause), "unknown", clause);
  assert.equal(check("Prereq: CSE 1223 or 2221."), "eligible");
  assert.equal(check("Prereq: CSE 1223 or above."), "eligible");
  assert.equal(check("Prereq: CSE 1223 and 2221."), "blocked");
  assert.equal(
    check(
      "Prereq: CSE 1223 and instructor consent. Not open to students with credit for CSE 1223.",
    ),
    "blocked",
  );
  assert.equal(check("Prereq: CSE 2221 and instructor consent."), "blocked");
  assert.equal(check("Prereq: CSE 2221 or instructor consent."), "unknown");
  item.status = "in-progress";
  assert.equal(check("Prereq: CSE 1223 and instructor consent."), "unknown");
  assert.equal(check("Prereq: CSE 1223."), "conditional");
});

test("only a simple, dated prerequisite and an explicitly known grade can resolve a grade floor", () => {
  let i = 0;
  const plan = addPlanningCourse(
    emptyPlan(),
    { subject: "CSE", number: "1223" },
    "Autumn2026",
    () => "grade-" + ++i,
  );
  const row = plan.semesters[0].courses[0];
  row.status = "completed";
  const check = (clause) =>
    courseEligibility(plan, "Spring2027", "Prereq: " + clause, "CSE", [
      { code: "CSE", title: "Computer Science and Engineering" },
    ]);
  row.bdpGrade = "C-";
  assert.equal(check("CSE 1223 with a grade of C or better."), "blocked");
  assert.equal(check("CSE 1223 with a C− or better."), "eligible");
  assert.equal(check("Minimum grade of C in CSE 1223."), "blocked");
  assert.equal(check("UNKNOWN 1223 with a C− or better."), "unknown");
  assert.equal(
    check("CSE 1223 with a C or better, or permission of instructor."),
    "unknown",
  );
  row.bdpGrade = "PA";
  assert.equal(check("CSE 1223 with a grade of C or better."), "unknown");
  row.bdpGrade = "A";
  assert.equal(
    courseEligibility(
      plan,
      "Autumn2026",
      "Prereq: minimum grade of C in CSE 1223.",
      "CSE",
      [],
    ),
    "blocked",
  );
});
test("unknown placement and equivalent routes keep a missing course from becoming a hard block", () => {
  const plan = emptyPlan();
  const check = (clause) =>
    courseEligibility(plan, "Spring2027", "Prereq: " + clause, "CSE", [
      { code: "MATH", title: "Math" },
    ]);
  for (const clause of [
    "Math 1130 or above, or Math Placement Level L.",
    "Math Placement Level L or Math 1130.",
    "Math 1130 or equivalent.",
    "Math 1130 or higher, or placement by exam.",
  ])
    assert.equal(check(clause), "unknown", clause);
  assert.equal(check("Math 1130 or above."), "blocked");
  assert.equal(check("Math 1130 and placement by exam."), "blocked");
  assert.equal(check("Math 1130 or Math 1151."), "blocked");
});

test("admission, credit thresholds and concurrent conditions are independent of attendance", () => {
  const p = addPlanningCourse(
    emptyPlan(),
    { subject: "CSE", number: "1223" },
    "Autumn2026",
    () => "eligibility-credit",
  );
  const record = p.semesters[0].courses[0];
  const check = (description) =>
    courseEligibility(p, "Spring2027", description, "CSE", []);
  for (const status of ["completed", "in-progress"]) {
    record.status = status;
    for (const description of [
      "Open only to students admitted to the major.",
      "Restricted to honors students.",
      "Enrollment limited to majors.",
      "A minimum of 30 credit hours is required.",
      "Prereq: CSE 1223 and a minimum of 30 credit hours.",
      "Prereq: CSE 1223 and completion of 60 semester hours.",
      "Prereq: CSE 1223 and 30 credits.",
      "Prereq: CSE 1223 or CSE 2221. Placement test required.",
      "Prereq: CSE 1223 or CSE 2221. Math Placement Level L required.",
      "Prereq: CSE 1223. Restricted to honors students.",
      "Prereq: CSE 1223. Open only to honors students.",
      "Prereq: CSE 1223. Co-requisite: CSE 2221.",
      "Prereq: CSE 1223 and concurrent enrollment in CSE 2221.",
      "Open only to honors students. Prereq: CSE 1223.",
      "Prereq: CSE 1223. Coreq: CSE 2221.",
      "Prereq or concur: CSE 2221.",
    ])
      assert.equal(check(description), "unknown", description);
    assert.equal(
      check("Prereq: CSE 1223 or equivalent."),
      status === "completed" ? "eligible" : "conditional",
    );
    assert.equal(check("Prereq: CSE 2221 and at least 30 credits."), "blocked");
  }
});
