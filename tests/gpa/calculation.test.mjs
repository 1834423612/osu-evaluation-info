import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { setCourseResults } from "../../src/lib/planning/record-results.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import {
  letterGrades,
  reportedGrades,
} from "../../src/lib/planning/final-grades.ts";
import {
  calculateGpa,
  gradePoints,
  projectGoal,
  simulateSemester,
} from "../../src/lib/gpa/calculation.ts";

const au = "Autumn2026",
  sp = "Spring2027";
function record(...values) {
  return planSchema.parse({
    ...emptyPlan(),
    semesters: values.map(
      (
        [
          number,
          grade,
          credits = 3,
          term = au,
          change = {},
          creditOrigin = "institutional",
        ],
        i,
      ) => ({
        term,
        creditOrigin,
        reportedCredits: null,
        courses: [
          {
            subject: "CSE",
            number,
            bdpGrade: grade,
            credits,
            status: "completed",
            kind: "course",
            evidenceRole: "observation",
            id: "row-" + i,
            page: null,
            ...change,
          },
        ],
      }),
    ),
  });
}

test("imported OSU report and a legacy copy retain final marks without assuming grades from options", () => {
  const { plan } = parsePlanLines(
    [
      "Student Plan",
      "Autumn 2026",
      "CSE 2221 Software I 4 hours B+",
      "CSE 2321 Foundations 3 hours E",
      "Spring 2027",
      "CSE 2231 Software II 4 hours PA",
    ].map((text) => ({ text, page: 1 })),
    "student-plan",
  );
  const grades = calculateGpa(plan);
  assert.equal(grades.total.units, 7);
  assert.equal(grades.total.earned, 8);
  assert.equal(grades.total.gpa, 13.2 / 7);
  const legacy = structuredClone(plan);
  legacy.schemaVersion = 5;
  for (const semester of legacy.semesters) {
    semester.campus = "MNS";
    for (const course of semester.courses) delete course.evidenceRole;
  }
  assert.deepEqual(calculateGpa(planSchema.parse(legacy)).total, grades.total);
  const uncertain = record(
    ["1110", "A", 3, au, { evidenceRole: "unknown" }],
    ["1111", "A", 3, au, { evidenceRole: undefined, status: "planned" }],
    [
      "1112",
      undefined,
      3,
      au,
      { evidenceRole: undefined, status: "completed" },
    ],
  );
  assert.equal(calculateGpa(uncertain).total.gpa, null);
});

test("only the 12 OSU GPA marks generate points, including two failures", () => {
  assert.deepEqual(
    letterGrades.map(gradePoints),
    [4, 3.7, 3.3, 3, 2.7, 2.3, 2, 1.7, 1.3, 1, 0, 0],
  );
  for (const grade of reportedGrades)
    if (!letterGrades.includes(grade)) assert.equal(gradePoints(grade), null);
  assert.equal(gradePoints(undefined), null);
  const result = calculateGpa(record(["1111", "E"], ["1112", "EN"]));
  assert.equal(result.total.gpa, 0);
  assert.equal(result.total.earned, 0);
  assert.equal(result.total.units, 6);
});

test("GPA hours differ from earned hours, chronological totals weight credits rather than terms", () => {
  const result = calculateGpa(
    record(
      ["2221", "B+", 1.5, sp],
      ["1101", "KA", 3, null, {}, "transfer"],
      ["1102", "EM", 3, null, {}, "exam"],
      ...[1, 2, 3, 5, 3, 2].map((credits, i) => ["120" + i, "A", credits]),
      ["1113", "E", 2, sp],
    ),
  );
  const [fall, spring] = result.terms;
  assert.equal(fall.term, au);
  assert.deepEqual(fall.summary, { units: 16, points: 64, earned: 16, gpa: 4 });
  assert.equal(fall.cumulative.earned, 22);
  assert.equal(spring.term, sp);
  assert.equal(spring.summary.units, 3.5);
  assert.equal(spring.summary.earned, 1.5);
  assert.equal(result.total.gpa, 68.95 / 19.5);
  assert.deepEqual(spring.cumulative, result.total);
});

test("withdrawals, pending marks, exam and transfer credits, missing hours and options cannot inflate GPA", () => {
  const result = calculateGpa(
    record(
      ["1010", "B", 3, null, {}, "transfer"],
      ["1011", "A", null],
      ["1012", "I"],
      ["1013", "PA"],
      ["1014", "S"],
      ["1015", "U"],
      ["1016", "W"],
      ["1017", "A", 4, au, { evidenceRole: "option" }],
      ["1018", "A", 3, au, { userStatus: "withdrawn-w" }],
      ["1019", "E", 0],
      ["1020", undefined, 3, au, { status: "planned" }],
    ),
  );
  assert.equal(result.total.gpa, null);
  assert.equal(result.total.earned, 9);
  assert.equal(result.total.units, 0);
  assert.ok(result.incomplete);
});

test("repeat attempts stay in GPA, duplicate imports collapse and earned hours are awarded once", () => {
  const result = calculateGpa(
    record(
      ["2221", "C"],
      ["2221", "C"],
      ["2221", "A", 3, sp],
      ["2222", "E"],
      ["2222", "B", 3, sp],
    ),
  );
  assert.equal(result.total.gpa, 2.25);
  assert.equal(result.total.earned, 6);
  assert.equal(result.total.units, 12);
  assert.ok(result.repeated);
  assert.equal(result.terms[0].rows.length, 2);
});

test("conflicting marks and hours need review and never win by import order", () => {
  const result = calculateGpa(
    record(
      ["2221", "C"],
      ["2221", "A"],
      ["2222", "B", 1],
      ["2222", "B", 2],
      ["2223", "C", 3, null],
    ),
  );
  assert.equal(result.total.gpa, null);
  assert.equal(result.total.earned, 0);
  assert.ok(result.incomplete);
});

test("private grade posted on an initially ungraded registration is read without mutating the plan", () => {
  let id = 0;
  const plan = addPlanningCourse(
    emptyPlan(),
    { subject: "CSE", number: "2221" },
    au,
    () => "manual-" + ++id,
  );
  const saved = setCourseResults(plan, au, [
    { id: plan.semesters[0].courses[0].id, grade: "A-", hours: 4 },
  ]);
  const before = structuredClone(saved);
  assert.equal(calculateGpa(plan).total.gpa, null);
  const result = calculateGpa(saved);
  assert.equal(result.terms[0].rows[0].grade, "A-");
  assert.equal(result.total.units, 4);
  assert.equal(result.total.gpa, 3.7);
  assert.deepEqual(saved, before);
});

test("a hypothetical term weighs failure hours, allows a zero GPA, and never treats PA as zero points", () => {
  const trial = simulateSemester({ units: 10, gpa: 3 }, [
    { grade: "A", hours: 3 },
    { grade: "PA", hours: 1 },
    { grade: "EN", hours: 2 },
  ]);
  assert.equal(trial.semester.gpa, 2.4);
  assert.equal(trial.cumulative, 2.8);
  assert.equal(
    simulateSemester({ units: 0, gpa: 0 }, [{ grade: "E", hours: 1 }])
      .cumulative,
    0,
  );
  assert.equal(
    simulateSemester({ units: 0, gpa: 0 }, [{ grade: "S", hours: 1 }])
      .cumulative,
    null,
  );
});

test("straight-A projection distinguishes already met, impossible and first-term goals", () => {
  const args = { units: 30, gpa: 3, target: 3.5, load: 15, terms: 2 };
  const result = projectGoal(args);
  assert.equal(result.needed, 4);
  assert.equal(result.best, 3.5);
  assert.equal(result.minimum, 2);
  assert.equal(projectGoal({ ...args, terms: 1 }).needed, 4.5);
  assert.equal(projectGoal({ ...args, target: 3 }).minimum, 0);
  assert.equal(projectGoal({ ...args, target: 4 }).minimum, null);
  assert.equal(projectGoal({ ...args, units: 0, target: 4 }).minimum, 1);
  assert.equal(projectGoal({ ...args, load: 7.5 }).minimum, 4);
  assert.equal(projectGoal({ ...args, gpa: 3.7, target: 3.8 }).minimum, 1);
});
