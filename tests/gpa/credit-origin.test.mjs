import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateGpa,
  simulateSemester,
} from "../../src/lib/gpa/calculation.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import {
  addPlanningCourse,
  boardCourses,
  plannedPlacement,
} from "../../src/lib/planning/workspace.ts";
import { mergeSnapshots } from "../../src/lib/planning/snapshots.ts";
import {
  canAnnotate,
  canFinish,
  setCourseResults,
} from "../../src/lib/planning/record-results.ts";

const au = "Autumn2026";
test("a planned duplicate cannot be allocated or moved past an unresolved transfer or exam record", () => {
  const code = { subject: "MATH", number: "1151" };
  let seq = 0;
  const id = () => "draft-" + ++seq;
  for (const origin of ["exam", "transfer"]) {
    const draft = addPlanningCourse(emptyPlan(), code, au, id);
    const award = student(
      origin === "exam" ? "Test Credits" : "Transfer Credits",
      "MATH 1151 Calculus 5h Completed",
    );
    award.semesters[0].courses[0].status = "unknown";
    for (const plan of [
      mergeSnapshots(draft, award),
      mergeSnapshots(award, draft),
    ]) {
      assert.equal(plannedPlacement(plan, code)?.protectedRecord, true);
      assert.throws(
        () =>
          addPlanningCourse(plan, code, "Spring2027", id, {
            keepPlannedPlacement: true,
          }),
        /already completed or in progress/,
      );
      assert.equal(calculateGpa(plan).total.earned, 0);
    }
  }
});
test("an undated standard-audit echo of EARTHSC 1121 stays in transfer credit only", () => {
  const credit = student(
    "Transfer Credits",
    "EARTHSC 1121 Earth Science 3h Completed",
  );
  const audit = parsePlanLines(
    ["Degree Audit", "EARTHSC 1121 Earth Science 3h Completed"].map((text) => ({
      text,
      page: 1,
    })),
    "standard-audit",
  ).plan;
  for (const plan of [
    mergeSnapshots(credit, audit),
    mergeSnapshots(audit, credit),
  ]) {
    assert.deepEqual(
      boardCourses(plan).map((r) => r.term),
      ["credit"],
    );
    const result = calculateGpa(plan);
    assert.deepEqual(
      result.other.map((r) => r.source),
      ["transfer"],
    );
    assert.equal(result.incomplete, false);
    assert.equal(result.total.units, 0);
    assert.equal(result.earnedBySource.transfer, 3);
    assert.equal(result.earnedBySource.institutional, 0);
  }
  audit.semesters[0].courses[0].credits = 4;
  assert.equal(calculateGpa(mergeSnapshots(credit, audit)).other.length, 2);
});
test("course-only AU26 audit dates are postings of one earned award, not extra Ohio State semesters", () => {
  for (const [heading, mark, code, source] of [
    ["Transfer Credits", "KA", "EARTHSC 1121", "transfer"],
    ["Transfer Credits", "Completed", "EARTHSC 1121", "transfer"],
    ["AP Credits", "Completed", "CHINESE 1101.01", "exam"],
  ]) {
    const earned = student(heading, code + " Sample 4h " + mark);
    const audits = ["standard-audit", "expanded-audit"].map((source) => {
      const report = parsePlanLines(
        ["Degree Audit", code + " Sample 4h Completed"].map((text) => ({
          text,
          page: 1,
        })),
        source,
      ).plan;
      report.semesters[0].courses[0].term = au;
      return report;
    });
    const plan = mergeSnapshots(mergeSnapshots(earned, audits[0]), audits[1]);
    const result = calculateGpa(plan);
    assert.equal(result.terms.length, 0);
    assert.equal(result.incomplete, false);
    assert.equal(result.earnedBySource[source], 4);
    assert.deepEqual(
      boardCourses(plan).map((r) => r.term),
      ["credit"],
    );
    assert.equal(plan.semesters.length, 3);
    const repeatedReport = mergeSnapshots(plan, earned);
    assert.equal(calculateGpa(repeatedReport).terms.length, 0);
    assert.equal(calculateGpa(repeatedReport).earnedBySource[source], 4);
    assert.deepEqual(
      boardCourses(repeatedReport).map((r) => r.term),
      ["credit"],
    );
    const conflict = structuredClone(earned);
    conflict.semesters[0].courses[0].credits = 5;
    assert.equal(
      calculateGpa(mergeSnapshots(plan, conflict)).terms[0].term,
      au,
    );
    for (const evidence of [
      { bdpGrade: "B" },
      { repeated: true },
      { credits: 3 },
      { credits: null },
      { section: "0100" },
      { userStatus: "registered" },
      { session: "1" },
    ]) {
      const copy = structuredClone(audits[0]);
      Object.assign(copy.semesters[0].courses[0], evidence);
      const independent = mergeSnapshots(earned, copy);
      assert.deepEqual(
        boardCourses(independent)
          .map((r) => r.term)
          .sort(),
        [au, "credit"],
      );
      assert.equal(
        calculateGpa(independent).terms[0].term,
        au,
        JSON.stringify(evidence),
      );
      if (evidence.bdpGrade)
        assert.equal(calculateGpa(independent).total.gpa, 3);
    }
    const dated = structuredClone(audits[0]);
    dated.semesters[0].term = au;
    assert.equal(boardCourses(mergeSnapshots(earned, dated)).length, 2);
    assert.equal(calculateGpa(mergeSnapshots(earned, dated)).terms[0].term, au);
  }
});
function student(...lines) {
  return parsePlanLines(
    ["Student Plan", ...lines].map((text) => ({ text, page: 1 })),
    "student-plan",
  ).plan;
}
function saved(...rows) {
  return planSchema.parse({
    ...emptyPlan(),
    schemaVersion: 5,
    semesters: [
      {
        term: au,
        creditOrigin: "institutional",
        reportedCredits: null,
        courses: rows.map(([number, title, changes], i) => ({
          id: "row-" + i,
          subject: "MATH",
          number,
          title,
          kind: "course",
          status: "completed",
          evidenceRole: "observation",
          page: null,
          credits: 3,
          ...changes,
        })),
      },
    ],
  });
}

test("student-plan inline test and transfer awards never turn a posting term into attendance", () => {
  const plan = student(
    "Autumn 2026",
    "MATH 1151 Calculus 5h TRANSFERRED Autumn '26 A",
    "ENGLISH 1110 English (AP) 3h Completed A",
    "CHEM 1210 IB Credit 5h Completed B+",
    "FRENCH 1101 CLEP 4h Completed",
    "ART 2210 Painting 2h EM",
    "HISTORY 1151 History 3h KA",
    "MECHENG 3503 Heat Transfer 3h B",
  );
  const grades = calculateGpa(plan);
  assert.deepEqual(
    grades.terms.map((s) => s.rows.map((c) => c.code)),
    [["MECHENG 3503"]],
  );
  assert.deepEqual(grades.total, { units: 3, points: 9, earned: 25, gpa: 3 });
  assert.equal(grades.other.length, 6);
  assert.deepEqual(grades.earnedBySource, {
    institutional: 3,
    transfer: 8,
    exam: 14,
  });
  assert.equal(
    grades.other.filter((row) => row.source === "transfer").length,
    2,
  );
  assert.equal(boardCourses(plan).filter((r) => r.term === "credit").length, 6);
  assert.equal(
    plan.semesters.filter((s) => s.term).flatMap((s) => s.courses).length,
    1,
  );
});

test("exam headers, including AP, IB and CLEP, identify awards but never assert completion", () => {
  for (const heading of [
    "AP Credit",
    "AP/IB/CLEP Credits",
    "Advanced Placement",
    "IB Test Credits",
    "International Baccalaureate",
    "CLEP Credits",
    "Credit by Examination",
    "Test Credits",
  ]) {
    const plan = student(
      "Autumn 2026",
      "CSE 2221 Software 4h A-",
      heading,
      "MATH 1151 Calculus 5h Completed",
      "CHEM 1210 Chemistry 5h Pending EM",
      "ART 3000 Painting 2h Planned",
      "ART 2000 Drawing 3h Grade: A",
      "Spring 2027",
      "HISTORY 1151 History 3h B",
    );
    const grades = calculateGpa(plan);
    assert.equal(grades.other.length, 1, heading);
    assert.equal(grades.other[0].source, "exam", heading);
    assert.equal(grades.total.units, 7, heading);
    assert.equal(grades.total.earned, 12, heading);
    const eligible = boardCourses(plan).filter((row) => row.term === "credit");
    assert.equal(eligible.length, 4, heading);
    assert.ok(
      eligible.every((row) => !canFinish(row) && !canAnnotate(row)),
      heading,
    );
  }
});

test("legacy labels, stale personal grades and award codes stay outside GPA without rewriting saved data", () => {
  const plan = saved(
    [
      "1151",
      "Transfer credit from another institution",
      { bdpGrade: "A", evidenceRole: undefined },
    ],
    [
      "1152",
      "Calculus (AP)",
      { personalResult: { term: au, hours: 3, grade: "B" } },
    ],
    ["1153", "IB credit", { bdpGrade: "C" }],
    [
      "1154",
      "CLEP exam",
      { status: "planned", personalResult: { term: au, hours: 3, grade: "A" } },
    ],
    ["1155", "Transfer of Learning", { bdpGrade: "B+" }],
    ["1156", "Heat and Mass Transfer", { bdpGrade: "B+" }],
    ["1157", "Calculus IB", { bdpGrade: "B+" }],
    ["1158", "Test credit", { status: "planned" }],
    ["1159", "Calculus", { bdpGrade: "KM" }],
    ["1160", "Calculus", { bdpGrade: "EM" }],
  );
  const before = structuredClone(plan);
  const result = calculateGpa(plan);
  assert.equal(result.total.units, 9);
  assert.equal(result.total.earned, 24);
  assert.equal(result.other.length, 5);
  assert.equal(result.terms[0].rows.length, 3);
  const external = boardCourses(plan).filter((r) => r.term === "credit");
  assert.equal(external.length, 7);
  assert.ok(external.every((row) => !canFinish(row) && !canAnnotate(row)));
  assert.throws(
    () => setCourseResults(plan, au, [{ id: "row-7", grade: "A" }]),
    /result_attempt_changed/,
  );
  assert.deepEqual(plan, before);
});

test("an external award cannot overwrite the OSU attempt of the same code and term or grant credit twice", () => {
  for (const rows of [
    [
      ["1151", "Calculus", { bdpGrade: "A" }],
      ["1151", "Calculus", { bdpGrade: "KA" }],
    ],
    [
      ["1151", "Calculus (AP)", {}],
      ["1151", "Calculus", { bdpGrade: "A" }],
    ],
    [
      ["1151", "Calculus", { bdpGrade: "EM" }],
      [
        "1151",
        "Calculus",
        {
          status: "planned",
          personalResult: { term: au, grade: "A", hours: 3 },
        },
      ],
    ],
  ]) {
    const plan = saved(...rows);
    const result = calculateGpa(plan);
    assert.deepEqual(result.total, { gpa: 4, points: 12, units: 3, earned: 3 });
    assert.equal(result.terms[0].rows.length, 1);
    assert.equal(result.other.length, 1);
    assert.equal(result.incomplete, false);
    assert.deepEqual(
      boardCourses(plan)
        .map((row) => row.term)
        .sort(),
      [au, "credit"],
    );
  }
  const imported = student(
    "Autumn 2026",
    "MATH 1151 Calculus 3h KA",
    "MATH 1151 Calculus 3h A",
  );
  assert.equal(calculateGpa(imported).total.gpa, 4);
  assert.equal(calculateGpa(imported).other.length, 1);
});

test("legacy terminal marks and duplicate award records keep one verified credit amount", () => {
  for (const ordered of [true, false]) {
    const duplicate = [
      ["1151", "Calculus 3 KA", { credits: null }],
      ["1151", "Calculus", { bdpGrade: "KA" }],
    ];
    const plan = saved(
      ...(ordered ? duplicate : duplicate.reverse()),
      ["1152", "Calculus 3 EM", {}],
      ["1153", "Statistics 3 hours AP", {}],
      ["1154", "Geometry 3h IB", {}],
    );
    const result = calculateGpa(plan);
    assert.equal(result.terms.length, 0);
    assert.equal(result.other.length, 4);
    assert.equal(result.total.gpa, null);
    assert.equal(result.incomplete, false);
    assert.deepEqual(result.earnedBySource, {
      institutional: 0,
      transfer: 3,
      exam: 9,
    });
  }
  const conflict = calculateGpa(
    saved(
      ["1151", "Calculus 3 KA", { credits: 2 }],
      ["1151", "Calculus", { bdpGrade: "KA" }],
    ),
  );
  assert.equal(conflict.total.earned, 0);
  assert.ok(conflict.incomplete);
});

test("a test credit heading split across PDF columns and dated marks remain outside the semester", () => {
  const plan = parsePlanLines(
    [
      { text: "Autumn 2026", page: 1 },
      {
        text: "IB Credits",
        page: 1,
        cells: [
          { x: 20, text: "IB" },
          { x: 115, text: "Credits" },
        ],
      },
      { text: "MATH 1151 Calculus 3h Completed", page: 1 },
      { text: "Spring 2027", page: 1 },
      { text: "MATH 1152 Calculus 3 EM", page: 1 },
      { text: "MATH 1153 Calculus 3 KA", page: 1 },
      { text: "MATH 1154 Calculus 3h Completed B", page: 1 },
    ],
    "student-plan",
  ).plan;
  assert.equal(
    boardCourses(plan).filter((row) => row.term === "credit").length,
    3,
  );
  const result = calculateGpa(plan);
  assert.equal(result.terms.length, 1);
  assert.equal(result.total.gpa, 3);
  assert.equal(result.earnedBySource.institutional, 3);
});

test("an explicit examination mark takes precedence over a mixed credit section heading", () => {
  const result = calculateGpa(
    student(
      "Transfer Credits",
      "MATH 1151 Calculus 3h EM",
      "ENGLISH 1110 Writing 4h K",
    ),
  );
  assert.deepEqual(result.earnedBySource, {
    institutional: 0,
    exam: 3,
    transfer: 4,
  });
});

test("an AP/IB credit never adds to a simulated semester load", () => {
  const result = simulateSemester({ gpa: 3.5, units: 6 }, [
    { grade: "A", hours: 4 },
    { grade: "EM", hours: 5 },
    { grade: "K", hours: 3 },
  ]);
  assert.deepEqual(result.semester, {
    gpa: 4,
    units: 4,
    earned: 4,
    points: 16,
  });
  assert.equal(result.cumulative, 3.7);
});
