import assert from "node:assert/strict";
import test from "node:test";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { auditProgramView } from "../../src/lib/planning/requirement-outline.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import {
  requirementProgress,
  mergeSnapshots,
} from "../../src/lib/planning/snapshots.ts";
import {
  assignRequirement,
  requirementCoverage,
} from "../../src/lib/planning/groups.ts";
import { fixture, record, rule } from "./reference-fixtures.mjs";

const title = "ENGLISH 1110 Writing & Information Literacy";
const courseTitle = "ENGLISH 1110 First Year English Composition";
const code = "ENGLISH 1110.01";
const options = [code, "ENGLISH 1110.02", "ENGLISH 1110.03"];
const leaf = {
  title: courseTitle,
  options,
  unresolved: ["ENGLISH 1110.01H"],
};
function reference(plan, { children = [leaf], rules = [], extra = [] } = {}) {
  const f = fixture({
    title: "Program",
    children: [
      {
        title,
        children,
        rules: [rule("anyxof", 1), ...rules],
      },
      ...extra,
    ],
  });
  return projectReference(plan ?? f.plan, f.tree);
}
function report() {
  return parsePlanLines(
    [
      "AUDIT REPORT",
      "Program: TEST-BS",
      "Applied Version: AU2022",
      "Foundation (Courses: (1 taken, 2 remaining))",
      "-- " + title + " (Courses: (1 taken))",
      "---- " +
        courseTitle +
        " (through " +
        code +
        " First-Year Composition 3 hours TRANSFERRED Autumn '26 KA)",
    ].map((text) => ({ text, page: 2 })),
    "standard-audit",
  ).plan;
}
function posted(plan) {
  return plan.semesters.find((s) => s.creditOrigin === "transfer");
}
function view(plan, locale = "en") {
  const program = plan.programs.find((p) => p.reference);
  return auditProgramView(plan, program, locale).rules;
}
const grade = rule("mingrade", null, "grade", { grade: "C" });

test("the private requirement view identifies an insufficient grade without labelling the earned course a failure", () => {
  const f = record(fixture({}), code, "completed", "Autumn2026");
  const plan = reference(f.plan, { rules: [grade] });
  const attempt = plan.semesters[0].courses[0];
  attempt.bdpGrade = "D";
  const [, parent, choice] = view(plan);
  assert.equal(choice.status, "remaining");
  assert.equal(parent.status, "remaining");
  assert.match(choice.evidence.join(" "), /below the minimum/i);
  assert.equal(attempt.status, "completed");
  attempt.bdpGrade = "PA";
  const pending = view(plan, "zh")[2];
  assert.equal(pending.status, "unknown");
  assert.match(pending.evidence.join(" "), /无法确认/);
});

test("a matching private report explains a transfer in the same reference version without assigning credits", () => {
  const plan = reference(report(), { rules: [grade] });
  const snapshot = structuredClone(plan);
  const [root, parent, choice] = view(plan);
  for (const row of [parent, choice]) {
    assert.equal(row.status, "completed");
    assert.equal(row.source, "report");
    assert.equal(row.assigned, 0);
    assert.equal(requirementProgress(plan, row.id).state, "insufficient");
    assert.equal(requirementCoverage(plan, row.id).credits, 0);
  }
  assert.notEqual(root.status, "completed");
  assert.equal(choice.courses[0].creditOrigin, "transfer");
  assert.deepEqual(choice.record.codes, [code]);
  assert.match(choice.evidence.join(" "), /AU2022/);
  assert.match(view(plan, "zh")[2].evidence.join(" "), /第 2 页/);
  assert.deepEqual(plan, snapshot);
});

test("a course match alone is for review, even with a nearby version, report heading or allocation", () => {
  for (const change of [
    (p) => (p.programs[0].code = "OTHER-BS"),
    (p) => (p.programs[0].appliedVersion = "SP2023"),
    (p) => (p.programs[0].appliedVersion = null),
    (p) => (p.requirements[2].title = "Other class with a similar name"),
    (p) => (p.requirements[2].hierarchyReviewed = false),
    (p) =>
      p.allocations.forEach((a) => {
        a.confirmed = false;
      }),
    (p) => (p.documents[0].source = "manual"),
    (p) => (posted(p).courses[0].documentId = p.documents[1].id),
    (p) => (posted(p).documentId = p.documents[1].id),
    (p) => (p.requirements[2].reportedStatus = "remaining"),
  ]) {
    const plan = reference(report(), { rules: [grade] });
    change(plan);
    const [, parent, choice] = view(plan);
    assert.equal(choice.status, "unknown", change.toString());
    assert.equal(parent.status, "unknown");
    assert.equal(choice.source, "estimate");
    assert.equal(choice.assigned, 0);
    assert.equal(choice.courses[0].assignExisting, false);
    assert.match(choice.evidence.join(" "), /grade.*C/i);
  }
});

test("only exact active observations can be linked, with registration distinct from course completion", () => {
  for (const [status, registered] of [
    ["in-progress", false],
    ["planned", true],
    ["planned", false],
    ["completed", false],
  ]) {
    const f = fixture({});
    record(
      f,
      code,
      status,
      "Spring2027",
      null,
      registered ? { userStatus: "registered" } : {},
    );
    const plan = reference(f.plan);
    const choice = view(plan)[2];
    assert.equal(choice.status, "unknown");
    assert.equal(choice.record.kind, "unlinked");
    assert.deepEqual(choice.record.codes, [code]);
    assert.equal(!!choice.courses[0].registered, registered);
    assert.equal(choice.courses[0].assignExisting, status === "planned");
    assert.equal(choice.assigned, 0);
  }
  for (const [attempt, status, other] of [
    ["ENGLISH 1110", "completed"],
    ["ENGLISH 1110.01H", "completed"],
    [code, "withdrawn"],
    [code, "failed"],
    [code, "dropped"],
    [code, "completed", { evidenceRole: "option" }],
    [code, "planned", { userStatus: "dropped-no-w" }],
    [code, "planned", { userStatus: "withdrawn-w" }],
  ]) {
    const f = fixture({});
    record(f, attempt, status, "Spring2027", 3, other);
    const choice = view(reference(f.plan))[2];
    assert.equal(choice.status, "remaining");
    assert.equal(choice.record, undefined);
  }
});

test("conflicting private reports, assigned siblings and repeated attempts cannot claim a second completion", () => {
  const second = report();
  second.requirements[2].reportedStatus = "remaining";
  const conflict = reference(mergeSnapshots(report(), second));
  assert.equal(view(conflict)[2].status, "unknown");
  assert.equal(view(conflict)[2].record.kind, "conflict");
  assert.equal(view(conflict)[2].record.issue, "report");
  const duplicate = reference(report(), { extra: [{ ...leaf }] });
  for (const row of view(duplicate).slice(2)) {
    assert.equal(row.status, "unknown");
    assert.equal(row.assigned, 0);
  }
  const varied = report();
  record({ plan: varied }, code, "completed", "Spring2027", 4);
  const row = view(reference(varied))[2];
  assert.equal(row.status, "unknown");
  assert.equal(row.record.kind, "conflict");
  assert.equal(row.record.issue, "attempt");
});

test("a placement belongs to its linked requirement, and an unselected alternative stays out", () => {
  const f = fixture({});
  record(f, code, "planned", "Spring2027");
  record(f, options[1], "planned", "Spring2027");
  f.plan.schedule.groups = [
    {
      id: "group-1",
      kind: "alternatives",
      term: "Spring2027",
      selectedCourseId: "course-1",
      courseIds: ["course-1", "course-2"],
    },
  ];
  const plan = reference(f.plan, { extra: [code] });
  const sibling = plan.requirements.at(-1);
  plan.allocations.push({
    courseId: "course-1",
    requirementId: sibling.id,
    confirmed: true,
  });
  const [, , choice, linked] = view(plan);
  assert.equal(choice.status, "unknown");
  assert.equal(choice.courses[0].assignExisting, false);
  assert.equal(choice.record.kind, "conflict");
  assert.equal(choice.record.issue, "assignment");
  assert.deepEqual(choice.record.codes, [code]);
  assert.equal(linked.status, "unknown");
  assert.equal(linked.record.issue, "placement");
  assert.equal(linked.courses[0].assignExisting, false);
  assert.equal(linked.assigned, 0, "a placement needs exact catalog evidence");
});

test("different dated attempts require review, while repeated copies of the same report agree", () => {
  const copy = reference(mergeSnapshots(report(), report()));
  assert.equal(view(copy)[2].status, "completed");
  const enrolled = fixture({});
  record(enrolled, code, "planned", "Autumn2026");
  record(enrolled, code, "planned", "Spring2027");
  const duplicate = view(reference(enrolled.plan))[2];
  assert.equal(duplicate.record.kind, "conflict");
  assert.equal(duplicate.courses[0].assignExisting, false);
  const transfer = report();
  record({ plan: transfer }, code, "completed", null, 3);
  transfer.semesters.at(-1).creditOrigin = "exam";
  assert.equal(view(reference(transfer))[2].status, "unknown");
});

test("a verified link stays planned even when an unused option is assigned to a sibling", () => {
  let plan = reference(undefined, { extra: [options[1]] });
  let id = 0;
  for (const [i, row] of plan.requirements.slice(2).entries())
    plan = assignRequirement(
      plan,
      row.id,
      { subject: "ENGLISH", number: options[i].split(" ")[1] },
      "Spring2027",
      3,
      () => "linked-" + ++id,
      "COL",
    );
  const [choice, sibling] = view(plan).slice(2);
  for (const item of [choice, sibling]) {
    assert.equal(requirementProgress(plan, item.id).state, "planned");
    assert.equal(item.status, "planned");
    assert.equal(item.assigned, 1);
    assert.equal(item.record.kind, "linked");
  }
});

test("private status requires confirmation on the same exact option, including for in-progress reports", () => {
  const plan = report();
  const attempt = posted(plan).courses[0];
  delete posted(plan).creditOrigin;
  delete attempt.bdpGrade;
  attempt.status = "in-progress";
  plan.requirements[1].reportedStatus = "in-progress";
  plan.requirements[2].reportedStatus = "in-progress";
  const [parent, child] = view(reference(plan)).slice(1);
  assert.equal(parent.status, "in-progress");
  assert.equal(child.status, "in-progress");
  assert.equal(child.source, "report");
  assert.equal(child.assigned, 0);
  plan.requirements[2].alternatives[0].number = "1110.02";
  assert.equal(view(reference(plan))[2].status, "unknown");
});

test("a single match does not close a multi-course or credit minimum", () => {
  for (const minimum of [
    rule("minxcourses", 2, "courses"),
    rule("minxunits", 6, "credits"),
  ]) {
    const plan = reference(report(), {
      children: [{ ...leaf, rules: [minimum] }],
    });
    const choice = view(plan)[2];
    assert.notEqual(choice.status, "completed");
    assert.equal(choice.record.single, false);
    assert.equal(choice.assigned, 0);
  }
});

test("conditional, excluded or unsupported reference paths do not offer a personal match", () => {
  for (const change of [
    (p) => (p.programs[1].reference.state = "hold"),
    (p) => (p.requirements.at(-2).referenceRule.optional = true),
    (p) => (p.requirements.at(-2).referenceRule.restricted = true),
    (p) => (p.requirements.at(-2).referenceRule.check = true),
  ]) {
    const plan = reference(report());
    change(plan);
    const choice = view(plan)[2];
    assert.equal(choice.status, "unknown");
    assert.equal(choice.record, undefined);
    assert.equal(choice.blocked, true);
    assert.ok(!choice.courses.some((c) => c.assignExisting));
  }
  const excluded = view(
    reference(report(), { children: [{ ...leaf, excluded: [code] }] }),
  )[2];
  assert.equal(excluded.record, undefined);
  assert.ok(!excluded.courses.some((c) => c.number === "1110.01"));
});

test("a settled transfer on a locally linked path is not worded as future study or official approval", () => {
  const plan = report();
  plan.programs[0].appliedVersion = null;
  const local = reference(plan, { rules: [grade] });
  const choice = view(local)[2];
  const attempt = local.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.number === "1110.01");
  local.allocations.push({
    courseId: attempt.id,
    requirementId: choice.id,
    confirmed: true,
  });
  for (const item of view(local).slice(1, 3)) {
    assert.equal(item.status, "planned");
    assert.equal(item.record.kind, "linked");
    assert.equal(item.linkedStudy, "completed");
    assert.equal(item.source, "estimate");
    assert.match(item.evidence.join(" "), /taken.+school/i);
  }
  assert.match(view(local, "zh")[2].evidence.join(" "), /已修.+学校/);
});
