import { strict as assert } from "node:assert";
import test from "node:test";
import {
  nursingEntry,
  nursingPrerequisites,
  nursingWindow,
} from "../../src/lib/planning/nursing-entry.ts";
import { fixture, record } from "./reference-fixtures.mjs";
import { nursingPath } from "../../src/lib/planning/transition-guidance.ts";

const courses = [
  "BIOLOGY 1101",
  "CHEM 1110",
  "ANATOMY 2300",
  "EEOB 2520",
  "ENGLISH 1110.01",
  "PSYCH 1100",
  "SOCIOL 1101",
];
function study() {
  const input = fixture({
    title: "Nursing Prerequisites",
    children: [
      {
        title: "Chemistry Prerequisite",
        children: ["CHEM 1110", { children: ["CHEM 1206", "CHEM 1208"] }],
      },
      {
        title: "Biology Prerequisite",
        children: [
          "BIOLOGY 1113.01",
          { options: [], unresolved: ["BIOLOGY 9999"] },
        ],
      },
      { title: "Support Courses", children: ["MICRBIO 4010"] },
    ],
  });
  input.tree.program.code = "NURSING-BS";
  input.options.entryAsOf = "2026-12-26T11:30:00Z";
  return input;
}
function done(input, code, grade = "C+", credits = 3, term = "Autumn2026") {
  record(input, code, "completed", term, credits, { bdpGrade: grade });
  input.plan.semesters.at(-1).creditOrigin = "institutional";
}
const pick = (code, term = "1272", hours = 3) => ({ code, term, hours });

test("preparation uses a verified existing plan only once and never upgrades a reminder or a different term", () => {
  const input = study();
  input.options.start = "1272";
  record(input, "CHEM 1110", "planned", "Spring2027", 4);
  const m = {
    code: "CHEM 1110",
    status: "planned",
    term: "1272",
    courseId: "course-1",
    path: "0",
  };
  const evaluate = (matches) =>
    nursingPath(input, { picks: [], matches, terms: [{ term: "1272" }] });
  assert.equal(evaluate([m, m]).plannedHours, 4);
  assert.equal(evaluate([m]).planned, 1);
  assert.equal(evaluate([m]).completed, 0);
  for (const patch of [
    { term: "1278" },
    { code: "PSYCH 1100" },
    { courseId: "course-2" },
    { status: "in-progress" },
  ])
    assert.equal(evaluate([{ ...m, ...patch }]).planned, 0);
  input.plan.semesters[0].courses[0].userStatus = "registered";
  assert.equal(evaluate([m]).planned, 0);
});

test("Traditional BSN reads the public tree, adds college options and never splits chemistry", () => {
  const input = study();
  const groups = nursingPrerequisites(input.tree);
  assert.equal(groups.length, 7);
  assert.deepEqual(
    groups[1].filter((a) => a.includes("CHEM 1206") || a.includes("CHEM 1208")),
    [["CHEM 1206", "CHEM 1208"]],
  );
  assert(groups[0].flat().includes("BIOLOGY 1113.01"));
  assert(groups[1].flat().includes("CHEM 2520"));
  assert(!groups.flat(2).includes("MICRBIO 4010"));
  assert(!groups.flat(2).includes("BIOLOGY 9999"));
  assert(!groups.flat(2).includes("EEOB 2510"));
  input.tree.program.code = "NUR-PRE";
  assert.equal(nursingEntry(input).groups.length, 7);
  for (const code of ["RNNURS-BS", "ACCLNUR-BS", "LPNNURS-BS", "SCITEC-PRE"]) {
    input.tree.program.code = code;
    assert.deepEqual(nursingPrerequisites(input.tree), []);
    assert.equal(nursingEntry(input), null);
  }
});

test("Second-year window has inclusive Eastern dates and no inferred future cycle", () => {
  for (const [asOf, state] of [
    ["2026-10-01T03:59:59Z", "upcoming"],
    ["2026-10-01T04:00:00Z", "open"],
    ["2027-02-02T04:59:59Z", "open"],
    ["2027-02-02T05:00:00Z", "closed"],
    ["2027-12-15T22:00:00Z", "closed"],
    [undefined, "unknown"],
    ["2027-02-30T00:00:00Z", "unknown"],
  ])
    assert.equal(nursingWindow(asOf), state);
});

test("Predicted, ongoing, graded, disputed and missing prerequisites stay separate", () => {
  const input = study();
  done(input, "BIOLOGY 1101");
  done(input, "CHEM 1206", "A");
  done(input, "SOCIOL 1101", "C");
  done(input, "PSYCH 1100", "S");
  record(input, "ENGLISH 1110.01", "in-progress", "Spring2027", 3);
  record(input, "ANATOMY 2300", "planned", "Spring2027", 4, {
    evidenceRole: "option",
  });
  let entry = nursingEntry(input, [pick("EEOB 2520"), pick("ENGLISH 1110.01")]);
  assert.deepEqual(
    entry.groups.map((g) => g.state),
    [
      "completed",
      "missing",
      "missing",
      "planned",
      "in-progress",
      "review",
      "low-grade",
    ],
  );
  assert.equal(entry.earnedHours, 12);
  assert.equal(entry.plannedHours, 3);
  assert.equal(entry.inProgressHours, 3);
  assert.equal(entry.earliestAutumn, null);
  entry = nursingEntry(input, [pick("CHEM 1208"), pick("SOCIOL 1101")]);
  assert.equal(entry.planned, 2);
  assert.equal(entry.groups[1].term, "1272");
  assert.equal(entry.completed, 1);
  assert.equal(entry.inProgress, 1);
  assert.equal(
    entry.plannedHours,
    3,
    "A retake can improve a mark but not earn a second set of hours.",
  );
});

test("Seven projected courses and 30 hours give an autumn estimate only, with no direct admission or cross-ledger GPA", () => {
  const input = study();
  input.options.entryEvidence = { osuGpa: 3.2, courseHours: 9, osuHours: 9 };
  const picks = courses.map((code) => pick(code));
  let entry = nursingEntry(input, picks);
  assert.equal(entry.earliestAutumn, "1278");
  assert.equal(entry.admitted, false);
  assert.equal(entry.preNursing, false);
  assert.equal(entry.deadline, "2027-02-01");
  assert.equal(entry.preGpa, "met");
  assert.equal(entry.preHours, "unmet");
  assert.equal(entry.combinedGpa, "unknown");
  input.options.entryEvidence = {
    osuHours: 12,
    courseHours: 12,
    osuGpa: 3.19,
    combinedGpa: 3.2,
  };
  entry = nursingEntry(input, picks);
  assert.equal(entry.preHours, "met");
  assert.equal(entry.preGpa, "unmet");
  assert.equal(entry.combinedGpa, "met");
  assert.equal(
    nursingEntry(input, [...picks.slice(0, -1), pick("RURLSOC 1500", "1274")])
      .earliestAutumn,
    "1288",
  );
  input.options.entryAsOf = "2027-02-02T05:00:00Z";
  assert.equal(nursingEntry(input, picks).earliestAutumn, "1288");
  input.options.entryEvidence.combinedGpa = 3.19;
  assert.equal(nursingEntry(input, picks).combinedGpa, "unmet");
});

test("Neither overlapping credits nor future coursework can backdate a BSN application", () => {
  const input = study();
  input.options.entryEvidence = { courseHours: 21 };
  for (const code of courses) done(input, code);
  done(input, courses[0], "B", 3, "Spring2026");
  const entry = nursingEntry(input, [
    pick("NURSING 2271", "1278", 4),
    pick("NURSING 2200", "1278", 2),
    pick("ARTEDUC 1600", "1282", 3),
  ]);
  assert.equal(entry.earnedHours, 21);
  assert.equal(
    entry.earliestAutumn,
    null,
    "The BSN course sequence must not finance its own admission.",
  );
  assert.equal(
    nursingEntry(input, [
      pick("ARTEDUC 1600", "1272", 3),
      pick("STAT 1350.01", "1272", 3),
      pick("COMM 1100", "1278", 3),
    ]).earliestAutumn,
    "1288",
  );
});

test("A confirmed repeated prerequisite uses the best mark. Transfer, exam and ungraded records still need evaluation", () => {
  const input = study();
  done(input, "PSYCH 1100", "A", 3, "Spring2026");
  done(input, "PSYCH 1100", "C");
  done(input, "SOCIOL 1101", "K");
  input.plan.semesters.at(-1).creditOrigin = "transfer";
  done(input, "ANATOMY 2300", "EM");
  input.plan.semesters.at(-1).creditOrigin = "exam";
  record(input, "ENGLISH 1110.01", "completed", "Autumn2026", 3);
  record(input, "CHEM 1110", "withdrawn", "Spring2026", 4);
  const entry = nursingEntry(input);
  assert.equal(entry.completed, 1);
  assert.equal(entry.earnedHours, 12);
  assert.equal(entry.groups[5].state, "completed");
  for (const n of [2, 4, 6]) assert.equal(entry.groups[n].state, "review");
  assert.equal(entry.groups[1].state, "missing");
});

test("The 30-hour estimate honors the planning ledger's verified cross-listings", () => {
  const input = study();
  for (const code of courses) done(input, code);
  done(input, "ENGLISH 2264");
  const entry = nursingEntry(input, [
    pick("COMPSTD 2264"),
    pick("ARTEDUC 1600"),
  ]);
  assert.equal(entry.earnedHours, 24);
  assert.equal(entry.plannedHours, 3);
  assert.equal(entry.earliestAutumn, null);
});

test("Changing a goal or adding a what-if target cannot stand in for admission", () => {
  const input = study();
  input.options.specialization = "admitted";
  input.plan.documents = [
    { id: "s", source: "standard-audit", auditMode: "planned" },
  ];
  input.plan.programs = [
    { id: "n", documentId: "s", declaration: "declared", code: "NURSING-BS" },
  ];
  assert.equal(nursingEntry(input).admitted, false);
  input.plan.documents[0].auditMode = "official";
  assert.equal(nursingEntry(input).admitted, true);
  input.plan.programs[0].code = "NUR-PRE";
  assert.equal(nursingEntry(input).admitted, false);
  assert.equal(nursingEntry(input).preNursing, true);
  input.plan.hiddenPrograms = ["NUR-PRE"];
  assert.equal(nursingEntry(input).preNursing, false);
});

test("Drafts, same-term repeats and unchecked transfer awards cannot erase a low grade", () => {
  const input = study();
  done(input, "CHEM 1110", "C");
  done(input, "CHEM 1110", "K");
  input.plan.semesters.at(-1).creditOrigin = "transfer";
  record(input, "CHEM 1110", "planned", "Spring2027", 4);
  record(input, "SOCIOL 1101", "planned", "Spring2027", 3, {
    studySuggestion: { kind: "season", term: "Spring2027" },
  });
  const entry = nursingEntry(input, [pick("CHEM 1110", "1268")]);
  assert.equal(entry.groups[1].state, "low-grade");
  assert.equal(entry.groups[6].state, "missing");
  assert.equal(entry.earnedHours, 3);
  assert.equal(entry.plannedHours, 0);
  assert.equal(
    nursingEntry(input, [pick("CHEM 1110", "1272")]).groups[1].state,
    "planned",
  );
});

test("A report with disputed hours cannot be replaced by another draft of the same attempt", () => {
  const input = study();
  done(input, "PSYCH 1100", "A", 3);
  done(input, "PSYCH 1100", "A", 4);
  const entry = nursingEntry(input, [pick("PSYCH 1100", "1268")]);
  assert.equal(entry.earnedHours, 0);
  assert.equal(entry.groups[5].state, "review");
  assert.equal(entry.plannedHours, 0);
});

test("Reported transfer and exam hours count once, never as institutional pre-nursing credits", () => {
  const input = study();
  done(input, "BIOLOGY 1101", "K", 4);
  input.plan.semesters.at(-1).creditOrigin = "transfer";
  done(input, "ENGLISH 1110.01", "EM", 3);
  input.plan.semesters.at(-1).creditOrigin = "exam";
  input.options.entryEvidence = {
    osuHours: 9,
    courseHours: 13,
    examHours: 3,
    combinedGpa: 3.6,
  };
  let entry = nursingEntry(input);
  assert.equal(entry.earnedHours, 16);
  assert.equal(
    entry.preHours,
    "unknown",
    "College and EXP disagree on which hours qualify.",
  );
  assert.equal(entry.combinedGpa, "met");
  assert.equal(entry.preGpa, "unknown");
  input.options.entryEvidence = { osuHours: 12, combinedGpa: 4.01 };
  entry = nursingEntry(input);
  assert.equal(entry.earnedHours, 19);
  assert.equal(entry.preHours, "met");
  assert.equal(entry.combinedGpa, "unknown");
  input.options.entryEvidence = {
    osuHours: 12,
    courseHours: 6,
    osuGpa: 3.3,
    combinedGpa: 3.19,
  };
  entry = nursingEntry(input);
  assert.equal(entry.preHours, "unknown");
  assert.equal(entry.preGpa, "met");
  assert.equal(entry.combinedGpa, "unmet");
});

test("Use the current year as a lower bound, never inventing another annual application date", () => {
  const input = study();
  for (const code of courses) done(input, code);
  input.options.entryEvidence = { courseHours: 30 };
  for (const [asOf, autumn] of [
    ["2030-01-03T00:00:00Z", "1308"],
    ["2030-11-20T00:00:00Z", "1318"],
    ["2034-01-01T10:00:00Z", "1348"],
    ["bad", null],
  ]) {
    input.options.entryAsOf = asOf;
    const entry = nursingEntry(input);
    assert.equal(entry.earliestAutumn, autumn);
    assert.equal(entry.deadline, "2027-02-01");
  }
});

test("Unreviewed external records and private grades cannot establish C+ or OSU credit", () => {
  const input = study();
  input.plan.documents = [
    { id: "external", source: "student-plan", transferTranscript: true },
  ];
  done(input, "BIOLOGY 1101", "A", 12);
  input.plan.semesters.at(-1).documentId = "external";
  record(input, "PSYCH 1100", "completed", "Spring2026", 3, {
    personalResult: { term: "Spring2026", grade: "A" },
  });
  const entry = nursingEntry(input);
  assert.equal(entry.preHours, "unknown");
  assert.equal(entry.completed, 0);
  assert.equal(entry.groups[0].state, "review");
  assert.equal(entry.groups[5].state, "review");
});

test("Same-term conflicting marks remain under review, irrespective of report order", () => {
  for (const grades of [
    ["C", "A"],
    ["A", "C"],
  ]) {
    const input = study();
    for (const grade of grades)
      done(input, "BIOLOGY 1101", grade, 4, "Spring2027");
    const entry = nursingEntry(input, [pick("BIOLOGY 1101")]);
    assert.equal(entry.groups[0].state, "review");
    assert.equal(entry.plannedHours, 0);
    assert.equal(entry.earnedHours, 0);
  }
});
test("A private registration marker is not an in-progress report and cannot supersede posted evidence", () => {
  const input = study();
  done(input, "PSYCH 1100", "D", 3, "Spring2027");
  record(input, "PSYCH 1100", "planned", "Spring2027", 3, {
    userStatus: "registered",
  });
  record(input, "SOCIOL 1101", "planned", "Spring2027", 3, {
    userStatus: "registered",
  });
  const entry = nursingEntry(input, [pick("PSYCH 1100")]);
  assert.equal(entry.groups[5].state, "low-grade");
  assert.equal(entry.inProgress, 0);
  assert.equal(entry.inProgressHours, 0);
});
test("Same-term disputes still override a new preview when the term is inside the planning horizon", () => {
  const input = study();
  done(input, "CHEM 1110", "A", 4, "Spring2027");
  done(input, "CHEM 1110", "A", 5, "Spring2027");
  assert.equal(
    nursingEntry(input, [pick("CHEM 1110")]).groups[1].state,
    "review",
  );
});
