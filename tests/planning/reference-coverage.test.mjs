import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  rule,
  clause,
  course,
  record,
} from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import {
  requirementCoverage,
  actionableRequirements,
  assignRequirement,
} from "../../src/lib/planning/groups.ts";
import { requirementProgress } from "../../src/lib/planning/snapshots.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { planSchema } from "../../src/lib/planning/model.ts";
import { openRequirements } from "../../src/lib/catalog/recommendation-plan.ts";
const A = "CSE 1223",
  B = "CSE 2123",
  C = "CSE 3241",
  X = "CSE 2231";
let seq = 0;
const id = () => "row-" + ++seq;
const courseCode = (number) => ({ subject: "CSE", number });
const make = (f) => projectReference(f.plan, f.tree);
const gradeFloor = rule("mingrade", null, "grade", { grade: "C" });
const use = (p, r, number, credits = 3) =>
  assignRequirement(
    p,
    r.id,
    courseCode(number),
    "Spring2027",
    credits,
    id,
    "COL",
  );

test("a grade floor inherited from a parent controls both linked coverage and automatic choices, not earned hours", () => {
  for (const [grade, applies] of [
    ["C-", false],
    ["PA", false],
    ["C", true],
    [undefined, true],
  ]) {
    const f = fixture({
      children: [A],
      rules: [rule("anyxof", 1), gradeFloor],
    });
    const initial = make(f);
    const plan = use(initial, initial.requirements[1], "1223");
    Object.assign(plan.semesters[0].courses[0], {
      status: "completed",
      bdpGrade: grade,
    });
    for (const rule of plan.requirements) {
      assert.equal(
        requirementCoverage(plan, rule.id).fulfilled,
        applies,
        grade,
      );
      assert.equal(
        requirementCoverage(plan, rule.id).credits,
        applies ? 3 : 0,
        grade,
      );
    }
    const pinned = solveReference({ ...f, plan });
    assert.equal(
      pinned.matched.some((m) => m.code === A),
      applies,
      grade,
    );
    assert.equal(pinned.gaps.length > 0, !applies, grade);
    const unlinked = solveReference(
      record(f, A, "completed", "Autumn2026", 3, { bdpGrade: grade }),
    );
    assert.equal(unlinked.priorCredits, 3, grade);
    assert.equal(
      unlinked.matched.some((m) => m.code === A),
      applies,
      grade,
    );
  }
});
test("a low grade blocks only the affected route, not a valid alternative or an unrelated course", () => {
  const f = fixture({
    children: [
      {
        options: [A, B],
        rules: [rule("xfromcourseset", 1, "courses"), gradeFloor],
      },
      C,
    ],
  });
  const solution = solveReference(
    record(f, A, "completed", "Autumn2026", 3, { bdpGrade: "D" }),
  );
  assert.deepEqual(solution.picks.map((p) => p.code).sort(), [B, C]);
  assert.equal(solution.gaps.length, 0);
});
test("minimum grades on structured prerequisites respect alternatives and prevent a known insufficient result from unlocking a course", () => {
  for (const [grade, allowed] of [
    ["D", false],
    ["C-", false],
    ["PA", false],
    ["C", true],
    [undefined, true],
  ]) {
    const f = fixture(B, {
      [B]: {
        rules: [
          clause({
            op: "minimum_grade",
            grade: "C",
            arg: { op: "any", args: [course(A), course(X)] },
          }),
        ],
      },
    });
    const p = record(f, A, "completed", "Autumn2026", 3, { bdpGrade: grade });
    assert.equal(
      solveReference(p).picks.some((row) => row.code === B),
      allowed,
      grade,
    );
    assert.equal(
      solveReference(
        record(p, X, "completed", "Autumn2026", 3, { bdpGrade: "B" }),
      ).picks.some((row) => row.code === B),
      true,
      grade,
    );
  }
});
test("a grade attached directly to a prerequisite family applies to the specific variant", () => {
  const micro = "ECON 2001.01";
  const f = fixture(
    { children: [micro, B] },
    {
      [B]: {
        rules: [clause({ op: "pattern", code: "ECON 2001.XX", grade: "C" })],
      },
    },
  );
  const p = record(f, micro, "completed", "Autumn2026", 3, { bdpGrade: "D" });
  assert.equal(
    solveReference(p).picks.some((row) => row.code === B),
    false,
  );
});
test("linking a manually completed observation verifies effective status but keeps the original registration", () => {
  const personalResult = {
    term: "Autumn2026",
    grade: "B",
    campus: "COL",
    hours: 3,
  };
  const f = record(
    fixture({ children: [A, B] }),
    A,
    "in-progress",
    "Autumn2026",
    3,
    { personalResult },
  );
  const preview = solveReference(f);
  assert.equal(preview.priorCredits, 3);
  assert.equal(preview.matches[0].status, "completed");
  const applied = applyReferenceSchedule(f, preview, id, {
    acknowledge: true,
    links: preview.matches,
  });
  assert.equal(applied.semesters[0].courses[0].status, "in-progress");
  assert.deepEqual(
    applied.semesters[0].courses[0].personalResult,
    personalResult,
  );
  assert.equal(applied.allocations.length, 2);
});
test("reference groups need distinct children, courses and credits together, always estimates", () => {
  const f = fixture({
    children: [A, B, C],
    rules: [rule("anyxof", 2), rule("minxunits", 7, "credits")],
  });
  let plan = make(f);
  const [parent, a, b, c] = plan.requirements;
  plan = use(plan, a, "1223");
  assert.equal(requirementCoverage(plan, parent.id).fulfilled, false);
  assert.equal(requirementProgress(plan, a.id).state, "planned");
  assert.equal(requirementProgress(plan, parent.id).state, "insufficient");
  plan = use(plan, b, "2123");
  assert.equal(requirementCoverage(plan, parent.id).fulfilled, false);
  assert.deepEqual(
    openRequirements(plan, plan.programs[0].id).flatMap((n) => n.codes),
    [C],
  );
  plan = use(plan, c, "3241");
  assert.equal(requirementCoverage(plan, parent.id).credits, 9);
  assert.equal(requirementCoverage(plan, parent.id).fulfilled, true);
  assert.equal(requirementProgress(plan, parent.id).state, "planned");
  plan.semesters
    .flatMap((s) => s.courses)
    .forEach((c) => {
      c.status = "completed";
    });
  assert.equal(requirementProgress(plan, parent.id).state, "planned");
  assert.throws(() =>
    planSchema.parse({
      ...plan,
      requirements: plan.requirements.map((r) => ({
        ...r,
        reportedStatus: "completed",
      })),
    }),
  );
});

test("conditional and extra checks cannot substitute for k-of-n or fabricate course choices", () => {
  const f = fixture({
    children: [
      { check: true, title: "Minimum GPA" },
      {
        title: "If needed",
        children: [B],
        rules: [rule("anyxof", 0, "children", { comparison: "if_needed" })],
      },
      A,
    ],
    rules: [rule("anyxof", 1)],
  });
  const s = solveReference(f);
  assert.deepEqual(
    s.picks.map((p) => p.code),
    [A],
  );
  assert.deepEqual(s.checks.map((i) => i.title).sort(), [
    "If needed",
    "Minimum GPA",
  ]);
  const p = make(f);
  const [root, extra, opt, b, a] = p.requirements;
  assert.deepEqual(
    actionableRequirements(p).map((r) => r.id),
    [a.id],
  );
  for (const node of [root, extra, opt, b])
    assert.throws(() => use(p, node, "2123"));
  assert.throws(() => use(p, a, "2231"));
  assert.equal(requirementCoverage(p, root.id).fulfilled, false);
  assert.equal(requirementCoverage(use(p, a, "1223"), root.id).fulfilled, true);
  assert.deepEqual(
    openRequirements(p, p.programs[0].id).flatMap((r) => r.codes),
    [A],
  );
  const waiting = fixture({
    children: [{ check: true, title: "GPA" }],
    rules: [rule("anyxof", 1)],
  });
  assert.ok(solveReference(waiting).gaps.length > 0);
});

test("the same planned course cannot satisfy separate sibling groups in a reference", () => {
  const f = fixture({ children: [{ options: [A, B] }, { options: [A, C] }] });
  const p = make(f);
  const [root, a, b] = p.requirements;
  const placed = use(p, a, "1223");
  assert.throws(() => use(placed, b, "1223"));
  placed.allocations.push({ ...placed.allocations[0], requirementId: b.id });
  assert.equal(requirementCoverage(placed, root.id).fulfilled, false);
  assert.equal(requirementCoverage(placed, root.id).count, 1);
});

test("exactly one branch cannot be widened to reach a credit minimum", () => {
  const rootRules = [
    rule("anyxof", 1, "children", { comparison: "exactly" }),
    rule("minxunits", 6, "credits"),
  ];
  const f = fixture({ children: [A, B], rules: rootRules });
  const schedule = solveReference(f);
  assert.ok(schedule.gaps.length);
  assert.ok(schedule.picks.length <= 1);
  const p = make(f);
  const [root, a, b] = p.requirements;
  assert.equal(root.referenceRule.exactChildren, true);
  const next = use(p, a, "1223");
  assert.throws(() => use(next, b, "2123"));
  const valid = fixture({
    children: [A, { children: [B, C] }],
    rules: rootRules,
  });
  const answer = solveReference(valid);
  assert.equal(answer.gaps.length, 0);
  assert.deepEqual(answer.picks.map((v) => v.code).sort(), [B, C]);
});

test("manual and variable parent requirements never authorize automatic child suggestions", () => {
  for (const flag of ["manual", "variable"]) {
    const f = fixture({
      children: [A],
      rules: [
        rule("anyxof", 1, "children", { comparison: "all", [flag]: true }),
      ],
    });
    const p = make(f);
    assert.deepEqual(openRequirements(p, p.programs[0].id), []);
    const answer = solveReference(f);
    assert.deepEqual(answer.picks, []);
    assert.ok(answer.gaps.some((g) => g.kind === "manual"));
  }
});

test("only verified options of a supported version can drive discovery, never guessed titles", () => {
  const f = fixture({
    children: [
      A,
      { title: "Natural Science", review: true, options: [] },
      {
        title: "Major electives",
        options: [B],
        rules: [
          rule("xfromcourseset", 1, "courses"),
          rule("mingrade", null, null, { grade: "B" }),
        ],
      },
    ],
  });
  const p = make(f),
    id = p.programs[0].id;
  assert.deepEqual(
    openRequirements(p, id).map((r) => r.codes),
    [[A]],
  );
  p.programs[0].reference.state = "hold";
  assert.deepEqual(openRequirements(p, id), []);
  p.programs[0].reference.state = "tree_observed";
  p.programs[0].reference.edition = "20230101-r01";
  assert.deepEqual(openRequirements(p, id), []);
});

test("exact credit thresholds reject overshooting, including in partial previews", () => {
  const f = fixture(
    {
      options: [A, B, C],
      rules: [rule("xfromcourseset", 4, "credits", { comparison: "exactly" })],
    },
    { [A]: { credits: 3 }, [B]: { credits: 2 }, [C]: { credits: 2 } },
  );
  const s = solveReference(f);
  assert.equal(s.gaps.length, 0);
  assert.deepEqual(s.picks.map((p) => p.code).sort(), [B, C]);
  const p = make(f);
  const insufficient = use(p, p.requirements[0], "1223");
  assert.throws(() => use(insufficient, p.requirements[0], "2123", 2));
  const numeric = fixture({
    options: [A, B],
    rules: [rule("xfromcourseset", 4, "credits", { comparison: "exactly" })],
  });
  const answer = solveReference(numeric);
  assert.ok(answer.gaps.length > 0);
  assert.ok(answer.picks.reduce((sum, p) => sum + p.credits, 0) <= 4);
});

test("reference schedules share only immutable options with progress, never manual allocation evidence", () => {
  const f = fixture(
    { children: [A, B] },
    { [B]: { rules: [clause(course(A))] } },
  );
  record(f, X, "completed", "Spring2025");
  const s = solveReference(f);
  const plan = applyReferenceSchedule(f, s, id, { acknowledge: true });
  const [root, a] = plan.requirements;
  assert.equal(requirementProgress(plan, root.id).state, "planned");
  assert.equal(requirementProgress(plan, a.id).state, "planned");
  assert.equal(
    plan.requirements.some((r) => r.reportedStatus !== undefined),
    false,
  );
});

import { moveCourseGroup } from "../../src/lib/planning/groups.ts";
import * as scheduling from "../../src/lib/planning/schedule.ts";

test("moving a group, a course, or its campus invalidates a planned catalog estimate, never its assignment", () => {
  const f = fixture({
    options: [A],
    rules: [rule("xfromcourseset", 3, "credits", { comparison: "exactly" })],
  });
  const p = make(f);
  const [r] = p.requirements;
  const a = use(p, r, "1223");
  const cid = a.allocations[0].courseId;
  const group = a.schedule.groups[0];
  const pending = (moved) => {
    assert.equal(requirementProgress(moved, r.id).knownCredits, 0);
    assert.equal(requirementProgress(moved, r.id).state, "unresolved");
    assert.deepEqual(
      openRequirements(moved, r.programId).map((x) => x.codes),
      [[A]],
    );
    assert.equal(moved.allocations[0].courseId, cid);
  };
  const mns = structuredClone(a);
  mns.schedule.campuses = { Autumn2027: "MNS" };
  pending(moveCourseGroup(mns, group.id, "Autumn2027"));
  pending(scheduling.placeCourse(a, cid, "Autumn2027"));
  pending(scheduling.placeCourse(a, cid, null));
  const sameTerm = scheduling.setSemesterCampus(a, "Spring2027", "MNS");
  pending(sameTerm);
  const stale = structuredClone(a);
  stale.schedule.campuses = { Spring2027: "MNS" };
  pending(planSchema.parse(stale));
  const old = structuredClone(a);
  delete old.semesters[0].courses[0].catalogPlacement;
  pending(old);
  const refreshed = use(
    scheduling.setSemesterCampus(sameTerm, "Spring2027", "COL"),
    r,
    "1223",
  );
  assert.equal(requirementProgress(refreshed, r.id).knownCredits, 3);
  assert.equal(requirementProgress(a, r.id).knownCredits, 3);
  const exact = applyReferenceSchedule(f, solveReference(f), id, {
    acknowledge: true,
  });
  {
    const moved = scheduling.placeCourse(
      exact,
      exact.allocations[0].courseId,
      "Autumn2027",
    );
    assert.equal(requirementProgress(moved, r.id).knownCredits, 0);
    assert.equal(moved.semesters[0].courses[0].credits, null);
    assert.equal(exact.semesters[0].courses[0].credits, 3);
  }
  exact.semesters[0].courses[0].status = "completed";
  const protectedPlan = scheduling.setSemesterCampus(
    exact,
    exact.semesters[0].term,
    "MNS",
  );
  assert.equal(requirementProgress(protectedPlan, r.id).knownCredits, 3);
});

test("a count-only reference option without a current offering or in a different career remains open", () => {
  const f = fixture({ options: [A] });
  const p = make(f);
  const [r] = p.requirements;
  const missing = use(p, r, "1223", null);
  assert.equal(requirementProgress(missing, r.id).state, "unresolved");
  const assigned = use(p, r, "1223");
  const other = structuredClone(assigned);
  other.programs[0].reference.career = "GRAD";
  assert.equal(requirementProgress(other, r.id).state, "unresolved");
  assert.equal(requirementProgress(assigned, r.id).state, "planned");
});

test("a confirmed path cannot be invisibly repurposed by the solver", () => {
  const f = fixture({ children: [{ options: [A, B] }, A] });
  const p = make(f);
  const [, first] = p.requirements;
  f.plan = use(p, first, "1223");
  const preview = solveReference(f);
  assert.deepEqual(preview.matched, [
    { code: A, path: first.referenceRule.path },
  ]);
  assert.ok(preview.gaps.length > 0);
  assert.equal(preview.picks.length, 0);
  // The reservation must also survive a merged snapshot that retained only the group.
  f.plan.allocations = [];
  assert.deepEqual(solveReference(f).matched, preview.matched);
  // A different audit is allowed to match the same course independently.
  f.tree.program.id = 51;
  f.catalog.programId = 51;
  const independent = solveReference(f);
  assert.deepEqual(
    independent.picks.map((x) => x.code),
    [B],
  );
  assert.deepEqual(independent.gaps, []);
});

test("existing assignments consume exact child and parent quotas including otherwise optional children", () => {
  for (const spec of [
    {
      options: [A, B, C],
      rules: [rule("xfromcourseset", 4, "credits", { comparison: "exactly" })],
    },
    {
      children: [A, B, C],
      rules: [
        rule("anyxof", 1),
        rule("minxunits", 4, "credits", { comparison: "exactly" }),
      ],
    },
  ]) {
    const f = fixture(spec, {
      [A]: { credits: 3 },
      [B]: { credits: 2 },
      [C]: { credits: 2 },
    });
    const p = make(f);
    f.plan = use(p, p.requirements.at(spec.children ? 1 : 0), "1223");
    const preview = solveReference(f);
    assert.equal(preview.matched.length, 1);
    assert.ok(preview.gaps.length);
    assert.equal(preview.picks.length, 0);
    const success = fixture(spec, {
      [A]: { credits: 3 },
      [B]: { credits: 1 },
      [C]: { credits: 2 },
    });
    success.plan = f.plan;
    const exact = solveReference(success);
    assert.deepEqual(
      exact.picks.map((p) => p.code),
      [B],
    );
    assert.deepEqual(exact.gaps, []);
    const updated = applyReferenceSchedule(success, exact, id, {
      acknowledge: true,
    });
    assert.equal(
      requirementProgress(updated, p.requirements[0].id).knownCredits,
      4,
    );
    assert.equal(
      requirementProgress(updated, p.requirements[0].id).state,
      "planned",
    );
    assert.equal(solveReference({ ...success, plan: updated }).picks.length, 0);
  }
});

test("already reserved elective option does not require its remaining siblings", () => {
  const f = fixture({
    children: [{ options: [A, B] }, C],
    rules: [rule("anyxof", 1)],
  });
  const p = make(f);
  f.plan = use(p, p.requirements[1], "1223");
  const preview = solveReference(f);
  assert.deepEqual(
    preview.matched.map((x) => x.code),
    [A],
  );
  assert.deepEqual(preview.gaps, []);
  assert.deepEqual(preview.picks, []);
});

test("a completed summer prerequisite remains before autumn when summer isn't a decision period", () => {
  const f = fixture(
    { children: [A, B] },
    { [B]: { rules: [clause(course(A))] }, options: { count: 2 } },
  );
  record(f, A, "completed", "Summer2027");
  const preview = solveReference(f);
  assert.deepEqual(
    preview.picks.map((x) => [x.code, x.term]),
    [[B, "1278"]],
  );
  assert.deepEqual(preview.gaps, []);
});

import * as grouping from "../../src/lib/planning/groups.ts";

test("recheck credits after a move, then detach a reservation without deleting the course", () => {
  const f = fixture({ children: [A, B] });
  const p = make(f);
  const r = p.requirements[1];
  const a = use(p, r, "1223");
  const row = a.allocations[0];
  const moved = scheduling.placeCourse(a, row.courseId, "Autumn2027");
  const before = solveReference({ ...f, plan: moved });
  assert.equal(before.blockedByExisting, true);
  const older = a.semesters[0].courses[0].catalogPlacement;
  assert.throws(() => grouping.refreshAssignment(moved, row.courseId, older));
  assert.throws(() =>
    grouping.refreshAssignment(moved, row.courseId, {
      ...older,
      term: "Autumn2027",
      campus: "MNS",
    }),
  );
  const next = grouping.refreshAssignment(moved, row.courseId, {
    ...older,
    term: "Autumn2027",
  });
  assert.equal(requirementProgress(next, r.id).state, "planned");
  const preview = solveReference({ ...f, plan: next });
  assert.deepEqual(preview.gaps, []);
  assert.deepEqual(
    preview.picks.map((p) => p.code),
    [B],
  );
  const released = grouping.unlinkReference(
    next,
    row.requirementId,
    row.courseId,
  );
  assert.equal(released.allocations.length, 0);
  assert.equal(released.schedule.groups.length, 0);
  assert.equal(released.semesters[0].courses[0].id, row.courseId);
  assert.equal(released.schedule.placements[0].term, "Autumn2027");
  assert.notEqual(requirementProgress(released, r.id).state, "planned");
  const removed = grouping.removeCourseGroup(next, next.schedule.groups[0].id);
  assert.deepEqual(removed, released);
  assert.equal(requirementProgress(moved, r.id).state, "unresolved");
});

test("rechecking one assignment respects simultaneous limits and the current version", () => {
  const f = fixture({
    options: [A, B],
    rules: [rule("xfromcourseset", 3, "credits", { comparison: "exactly" })],
  });
  const p = make(f);
  const a = use(p, p.requirements[0], "1223");
  const { courseId } = a.allocations[0];
  const proof = a.semesters[0].courses[0].catalogPlacement;
  for (const delta of [{ hours: 4 }, { career: "GRAD" }])
    assert.throws(() =>
      grouping.refreshAssignment(a, courseId, { ...proof, ...delta }),
    );
  assert.equal(requirementProgress(a, p.requirements[0].id).knownCredits, 3);
});

test("an excluded summer or later draft cannot complete a requirement or unlock a dependent course", () => {
  for (const [term, code, count] of [
    ["Summer2027", "1274", 2],
    ["Autumn2027", "1278", 1],
  ]) {
    const input = fixture(
      { children: [A, B] },
      {
        terms: ["1272", "1274", "1278"],
        [A]: { terms: [code], rules: [clause(course(C))] },
        [B]: { terms: ["1278"], rules: [clause(course(A))] },
        options: { count },
      },
    );
    record(input, A, "planned", term);
    const preview = solveReference(input);
    assert.deepEqual(preview.matched, []);
    assert.deepEqual(preview.picks, []);
    assert.ok(preview.gaps.length);
    assert.ok(
      preview.checks.some(
        (check) => check.title === A && check.detail === term,
      ),
    );
  }
  const input = fixture(
    { children: [A, B, C] },
    {
      [B]: { terms: ["1278"], rules: [clause(course(A))] },
      options: { count: 2 },
    },
  );
  record(input, A, "planned", "Spring2027");
  for (const row of input.catalog.offerings)
    if (row.code === A) row.verifiedRules = false;
  const result = solveReference(input);
  assert.deepEqual(result.matched, []);
  assert.deepEqual(
    result.picks.map((x) => x.code),
    [C],
  );
  assert.equal(result.terms[0].locked, 3);
  assert.ok(result.gaps.length);
  applyReferenceSchedule(input, result, id, { acknowledge: true });
});

test("a draft cannot silently choose an unselected alternative or attach another campus", () => {
  const input = fixture({ children: [A, B] });
  record(input, A, "planned", "Spring2027");
  input.plan.schedule.groups = [
    {
      id: "options",
      kind: "alternatives",
      title: "Choice",
      term: "Spring2027",
      courseIds: ["course-1"],
      selectedCourseId: null,
    },
  ];
  const result = solveReference(input);
  assert.deepEqual(
    result.picks.map((p) => p.code),
    [B],
  );
  assert.ok(
    result.checks.some((c) => c.kind === "alternative" && c.title === A),
  );
  assert.deepEqual(result.matched, []);
  assert.ok(result.gaps.length);
  const saved = applyReferenceSchedule(input, result, id, {
    acknowledge: true,
  });
  assert.deepEqual(saved.schedule.groups, input.plan.schedule.groups);
  const other = fixture({ children: [A, B] }, { campus: "MNS" });
  const mismatch = solveReference(other);
  assert.equal(mismatch.picks.length, 0);
  assert.ok(mismatch.gaps.some((g) => g.kind === "campus"));
  assert.throws(
    () =>
      applyReferenceSchedule(
        other,
        { ...mismatch, blockedByExisting: false, picks: result.picks },
        id,
        { acknowledge: true },
      ),
    /invalid_placement/,
  );
});

test("a second career or a different in-progress load cannot silently underprice a semester", () => {
  const grad = fixture(A, { [A]: { credits: 6 }, options: { count: 1 } });
  Object.assign(grad.tree.program, {
    career: "GRAD",
    id: 234,
    code: "TEST-MS",
  });
  grad.catalog.programId = 234;
  for (const row of grad.catalog.offerings) row.career = "Graduate";
  const under = () =>
    fixture(
      { children: [A, B] },
      { [B]: { credits: 4, terms: ["1272"] }, options: { limit: 7, count: 1 } },
    );
  const f = under();
  f.plan = applyReferenceSchedule(grad, solveReference(grad), id, {
    acknowledge: true,
  });
  const p = solveReference(f);
  assert.deepEqual(p.matched, []);
  assert.deepEqual(p.picks, []);
  assert.ok(p.terms[0].blocked);
  const i = under();
  record(i, A, "in-progress", "Spring2027", 5);
  const current = solveReference(i);
  assert.equal(current.terms[0].locked, 5);
  assert.deepEqual(current.picks, []);
  assert.ok(current.terms[0].blocked);
  assert.ok(current.gaps.some((g) => g.kind === "load_conflict"));
  const missing = under();
  record(missing, A, "planned", "Spring2027", 6, {
    catalogPlacement: {
      term: "Spring2027",
      campus: "COL",
      career: "UGRD",
      hours: 6,
    },
  });
  assert.deepEqual(solveReference(missing).matched, []);
  assert.ok(solveReference(missing).terms[0].blocked);
});

test("the selected term must meet exact or minimum credit rules, including ancestors", () => {
  for (const size of [3, 5]) {
    for (const comparison of ["exactly", "at_least"]) {
      const target = fixture(
        {
          children: [
            {
              options: [A],
              rules: [rule("xfromcourseset", size, "credits", { comparison })],
            },
            B,
          ],
        },
        {
          [A]: { terms: ["1272", "1278"] },
          [B]: { terms: ["1278"], rules: [clause(course(A))] },
          options: { count: 2 },
        },
      );
      const spring = target.catalog.offerings.find(
        (o) => o.code === A && o.term === "1272",
      );
      spring.credits = spring.min = spring.max = 5;
      const preview = solveReference(target);
      const canPlaceBoth = size === 5 || comparison === "at_least";
      assert.deepEqual(
        preview.picks.map((x) => [x.code, x.term, x.credits]),
        canPlaceBoth
          ? [
              [A, "1272", 5],
              [B, "1278", 3],
            ]
          : [[A, "1278", 3]],
      );
      assert.equal(preview.gaps.length === 0, canPlaceBoth);
      applyReferenceSchedule(target, preview, id, { acknowledge: true });
    }
  }
  const root = fixture(
    {
      children: [A, B],
      rules: [
        rule("anyxof", 2),
        rule("minxunits", 6, "credits", { comparison: "exactly" }),
      ],
    },
    { options: { count: 2 } },
  );
  Object.assign(root.catalog.offerings[0], { credits: 4, min: 4, max: 4 });
  const preview = solveReference(root);
  assert.equal(preview.picks.find((x) => x.code === A)?.term, "1278");
  assert.equal(preview.gaps.length, 0);
  applyReferenceSchedule(root, preview, id, { acknowledge: true });
});

test("only explicit reviewed links can reuse the user's own records and never change the course status", () => {
  const f = fixture({ children: [A, B] });
  record(f, A, "completed", "Autumn2026");
  const original = structuredClone(f);
  const preview = solveReference(f);
  assert.deepEqual(
    preview.matches.map((r) => [r.code, r.courseId, r.status, r.linked]),
    [[A, "course-1", "completed", false]],
  );
  const noLink = applyReferenceSchedule(f, preview, id, { acknowledge: true });
  assert.equal(noLink.allocations.length, 1);
  const chosen = { ...preview.matches[0] };
  assert.throws(
    () => applyReferenceSchedule(f, preview, id, { links: [chosen] }),
    /confirm_conditions/,
  );
  for (const override of [
    { path: "0" },
    { code: B },
    { courseId: "course-2" },
    { status: "planned" },
  ]) {
    assert.throws(
      () =>
        applyReferenceSchedule(f, preview, id, {
          acknowledge: true,
          links: [{ ...chosen, ...override }],
        }),
      /invalid_match/,
    );
  }
  const yes = applyReferenceSchedule(f, preview, id, {
    acknowledge: true,
    links: [chosen],
  });
  assert.equal(yes.allocations.length, 2);
  assert.equal(
    requirementProgress(yes, yes.requirements[0].id).state,
    "planned",
  );
  assert.deepEqual(yes.semesters[0], original.plan.semesters[0]);
  assert.deepEqual(f, original);
  assert.ok(solveReference({ ...f, plan: yes }).matches.every((m) => m.linked));
  const released = grouping.unlinkReference(
    yes,
    yes.requirements[1].id,
    chosen.courseId,
  );
  assert.equal(released.allocations.length, 1);
  assert.deepEqual(released.semesters[0], original.plan.semesters[0]);
});

test("allow confirmation without a new course, preserve registration and verify assigned credits again", () => {
  for (const status of ["planned", "in-progress", "completed"]) {
    const f = record(fixture(A), A, status, "Spring2027");
    const preview = solveReference(f);
    assert.equal(preview.picks.length, 0);
    const saved = applyReferenceSchedule(f, preview, id, {
      acknowledge: true,
      links: preview.matches,
    });
    assert.equal(saved.semesters[0].courses[0].status, status);
    assert.equal(saved.allocations.length, 1);
    assert.equal(
      requirementProgress(saved, saved.requirements[0].id).knownCredits,
      3,
    );
    assert.equal(
      saved.semesters[0].courses[0].catalogPlacement?.career,
      status === "planned" ? "UGRD" : undefined,
    );
    f.catalog.offerings[0].credits = 5;
    assert.throws(
      () =>
        applyReferenceSchedule(f, preview, id, {
          acknowledge: true,
          links: preview.matches,
        }),
      /stale_preview/,
    );
  }
});
