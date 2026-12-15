import assert from "node:assert/strict";
import test from "node:test";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { auditProgramView } from "../../src/lib/planning/requirement-outline.ts";
import { requirementProgress } from "../../src/lib/planning/snapshots.ts";
import { academicRows } from "../../src/lib/planning/academic-evidence.ts";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
import { fixture, record, clause, course } from "./reference-fixtures.mjs";

function transcript() {
  const source = [
    "AUDIT REPORT",
    "Program: TEST-BS",
    "Foundation (Courses: (1 taken, 2 remaining))",
    "-- ENGLISH 1110 Writing & Information Literacy (Courses: (1 taken))",
    "---- ENGLISH 1110 First Year Composition (through ENGLISH 1110.01 First-Year Composition 3 hours TRANSFERRED Autumn '26 KA)",
    "-- Practice (at least 2 courses)",
    "-- MATH 1131 or 1151 Calculus (Courses: (1 remaining))",
  ];
  return parsePlanLines(
    source.map((text) => ({ text, page: 1 })),
    "standard-audit",
  ).plan;
}
const outline = (plan) => auditProgramView(plan, plan.programs[0], "zh").rules;
test("a compact report heading is not an extra course or a published minimum", () => {
  const plan = transcript();
  const [group, parent, leaf, minimum, either] = outline(plan);
  assert.equal(group.condition, "");
  assert.deepEqual(parent.courses, []);
  assert.deepEqual(
    leaf.courses.map((c) => c.number),
    ["1110.01"],
  );
  assert.equal(leaf.status, "completed");
  assert.equal(leaf.courses[0].creditOrigin, "transfer");
  assert.equal(leaf.source, "report");
  assert.match(minimum.condition, /2/);
  assert.deepEqual(
    either.courses.map((c) => c.number),
    ["1131", "1151"],
  );
});
test("reconcile old report rows on read without promoting unrelated numbers or changing the backup", () => {
  const plan = transcript();
  const [group, parent, leaf] = plan.requirements;
  group.minimumCourses = 3;
  parent.minimumCourses = 1;
  parent.alternatives = [{ subject: "ENGLISH", number: "1110" }];
  leaf.alternatives = [
    ...parent.alternatives,
    { subject: "ENGLISH", number: "1110.01" },
  ];
  leaf.kind = "unknown";
  leaf.minimumCourses = null;
  delete leaf.reportedStatus;
  const original = structuredClone(plan);
  const [root, top, choice] = outline(plan);
  assert.deepEqual(top.courses, []);
  assert.equal(root.condition, "");
  assert.equal(choice.status, "completed");
  assert.equal(requirementProgress(plan, leaf.id).state, "satisfied");
  assert.deepEqual(
    choice.courses.map((c) => c.number),
    ["1110.01"],
  );
  assert.deepEqual(plan, original);
  leaf.alternatives.push({ subject: "ENGLISH", number: "1110.02" });
  assert.deepEqual(
    outline(plan)[2].courses.map((c) => c.number),
    ["1110.01", "1110.02"],
  );
  plan.allocations.forEach((a) => {
    a.confirmed = false;
  });
  assert.notEqual(outline(plan)[2].status, "completed");
});
test("same-status enrollment prefers the dated observation in either report order", () => {
  const i = fixture({ children: ["TEST 2222"] });
  record(i, "TEST 1111", "in-progress", null);
  record(i, "TEST 1111", "in-progress", "Spring2027", 3, {
    userStatus: "registered",
  });
  for (let k = 0; k < 2; k++) {
    assert.deepEqual(
      academicRows(i.plan).map((r) => r.term),
      ["Spring2027"],
    );
    assert.equal(prepareStudy(i).fixed["TEST 1111"], 0);
    i.plan.semesters.reverse();
  }
});
test("report placeholders never consume capacity, but unresolved real courses still stop additions", () => {
  const i = fixture({ children: ["TEST 2222"] });
  record(i, "TEST 0000", "planned", "Spring2027", null, {
    kind: "placeholder",
    subject: null,
    number: null,
  });
  assert.equal(prepareStudy(i).base[0].blocked, false);
  record(i, "TEST 3333", "planned", "Spring2027", null);
  assert.equal(prepareStudy(i).base[0].blocked, true);
});
test("future registration carries its own prerequisite even when marked in progress", () => {
  const i = fixture(
    { children: ["TEST 1111", "TEST 2222"] },
    { "TEST 2222": { rules: [clause(course("TEST 1111"))] } },
  );
  record(i, "TEST 2222", "in-progress", "Spring2027", 3, {
    userStatus: "registered",
  });
  assert.equal(prepareStudy(i).locked[0]?.code, "TEST 2222");
});
