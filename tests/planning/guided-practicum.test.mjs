import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course, record } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
  studyProblems,
} from "../../src/lib/planning/reference-solver.ts";
import { validateAssignment } from "../../src/lib/planning/reference-optimizer.ts";

const field = "SOCWORK 4189",
  fall = "SOCWORK 4188.01",
  spring = "SOCWORK 4188.02";
function fieldYear() {
  const co = (c) => clause(course(c), "concurrent");
  const input = fixture(
    {
      children: [
        {
          title: "Autumn Year 4",
          children: [{ title: "Field Seminar I", children: [fall] }, field],
        },
        {
          title: "Spring Year 4",
          children: [{ title: "Field Seminar II", children: [spring] }, field],
        },
      ],
    },
    {
      terms: ["1298", "1302"],
      options: {
        start: "1298",
        count: 2,
        limit: 6,
        heavyLimit: 20,
        degree: {
          entry: "1268",
          graduation: "1302",
          admission: "admitted",
          education: "auto",
        },
      },
      [fall]: { credits: 1, rules: [co(field)] },
      [spring]: { credits: 1, rules: [clause(course(fall)), co(field)] },
      [field]: {
        credits: null,
        title: "Field Practicum",
        status: "variable",
        min: 1,
        max: 10,
        rules: [
          clause(
            { op: "any", args: [course(fall), course(spring)] },
            "concurrent",
          ),
        ],
      },
    },
  );
  input.tree.program.code = "SOCWORK-BS";
  input.tree.program.college = "Social Work";
  input.tree.version.label = "AU2024";
  return input;
}
test("variable practicum uses capacity twice without granting either course credit or satisfying the gap", () => {
  const input = fieldYear();
  const result = solveReference(input);
  assert.deepEqual(
    result.picks.map((p) => p.code),
    [fall, spring],
  );
  assert.ok(result.picks.every((p) => p.conditional));
  assert.deepEqual(
    result.terms.map((t) => [t.load, t.knownCredits, t.reservedHours]),
    [
      [1, 1, 5],
      [1, 1, 5],
    ],
  );
  assert.deepEqual(
    result.gaps.map((g) => [g.kind, g.title, g.detail]),
    [
      ["practicum", field, "Autumn2029"],
      ["practicum", field, "Spring2030"],
    ],
  );
  assert.equal(result.matched.length, 0);
  const plan = applyReferenceSchedule(
    input,
    result,
    (() => {
      let i = 0;
      return () => "field" + i++;
    })(),
    { acknowledge: true, drafts: true },
  );
  assert.equal(plan.allocations.length, 0);
  const courses = plan.semesters.flatMap((s) => s.courses);
  assert.equal(courses.length, 2);
  assert.ok(courses.every((c) => c.number !== "4189" && c.credits === null));
  const replay = solveReference({ ...input, plan });
  assert.deepEqual(
    replay.terms.map((t) => [t.load, t.reservedHours]),
    [
      [1, 5],
      [1, 5],
    ],
  );
  assert.equal(replay.gaps.filter((g) => g.kind === "practicum").length, 2);
  assert.ok(!replay.blockedByExisting);
  assert.ok(!replay.gaps.some((g) => g.kind === "prior"));
});
test("the reserve cannot satisfy an academic standing, displace a lock or bypass validation", () => {
  const input = fieldYear();
  input.options.limit = 5;
  const { problem } = studyProblems(input).choices[0];
  assert.equal(validateAssignment(problem, { [fall]: 0, [spring]: 1 }), false);
  assert.equal(solveReference(input).picks.length, 0);
  input.options.limit = 6;
  record(input, "TEST 1234", "in-progress", "Autumn2029", 1);
  assert.equal(solveReference(input).picks.length, 0);
});
test("unknown version, changed field range, campus mismatch, lost reciprocity or missing prerequisite needs review", () => {
  for (const change of [
    (i) => (i.tree.version.label = "AU2030"),
    (i) => (i.tree.program.code = "OTHER-BS"),
    (i) =>
      i.catalog.offerings
        .filter((r) => r.code === field)
        .forEach((r) => {
          r.max = 4;
        }),
    (i) =>
      i.catalog.offerings
        .filter((r) => r.code === field)
        .forEach((r) => {
          r.campus = "MNS";
        }),
    (i) =>
      i.catalog.offerings
        .filter((r) => r.code === field)
        .forEach((r) => {
          r.rules = [];
        }),
    (i) =>
      i.catalog.offerings
        .filter((r) => r.code === field)
        .forEach((r) => {
          r.rules.push(clause(course("SOCWORK 3501")));
        }),
  ]) {
    const input = fieldYear();
    change(input);
    const result = solveReference(input);
    assert.equal(result.picks.length, 0, change.toString());
    assert.equal(
      result.terms.some((t) => t.reservedHours),
      false,
    );
  }
});
