import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fixture, course, clause, record } from "./reference-fixtures.mjs";
import {
  studyProblems,
  placementWidth,
} from "../../src/lib/planning/reference-solver.ts";
import {
  optimizePlacement,
  validateAssignment,
} from "../../src/lib/planning/reference-optimizer.ts";

const python = process.env.PLANNING_ORTOOLS_PYTHON;
test(
  "independent CP-SAT oracle agrees on bounded pure assignment cases",
  { skip: !python, timeout: 60000 },
  () => {
    const a = "CSE 1223",
      b = "CSE 2123",
      c = "CSE 3241",
      d = "MATH 1151",
      e = "MATH 1152";
    const problems = [];
    function add(input) {
      const models = studyProblems(input, { width: 48 }).choices;
      assert.ok(models.length);
      problems.push(...models.map((x) => x.problem));
    }
    add(fixture({ children: [{ options: [a, b, d] }, c] }));
    add(
      fixture(
        { children: [a, b, c, d, e] },
        { [a]: { credits: 1.5 }, [b]: { credits: 1.5 }, options: { limit: 5 } },
      ),
    );
    add(
      fixture(
        { children: [a, b, c] },
        {
          [b]: { rules: [clause(course(a))] },
          [c]: { rules: [clause(course(b))] },
        },
      ),
    );
    add(
      fixture(
        { children: [a, b, c] },
        {
          [b]: { rules: [clause(course(c))] },
          [c]: { rules: [clause(course(b))] },
        },
      ),
    );
    add(
      fixture(
        { children: [a, b] },
        {
          [a]: { rules: [clause(course(b), "concurrent")] },
          [b]: { rules: [clause(course(a), "concurrent")] },
        },
      ),
    );
    add(
      fixture(
        { children: [a, b] },
        {
          [a]: { rules: [clause(course(b), "concurrent")] },
          [b]: { rules: [clause(course(a), "concurrent")] },
          options: { limit: 5 },
        },
      ),
    );
    add(
      fixture(
        { children: [a, b, c] },
        { [b]: { rules: [clause(null, "exclusion", { mentions: [a] })] } },
      ),
    );
    add(
      record(
        fixture(
          { children: [a, b, c] },
          { [b]: { rules: [clause(course(a), "prerequisite_or_concurrent")] } },
        ),
        a,
        "planned",
        "Autumn2027",
      ),
    );
    add(
      fixture(
        { children: [a, b, c] },
        {
          [c]: {
            rules: [
              clause({ op: "any", args: [course(a), { op: "permission" }] }),
            ],
          },
        },
      ),
    );
    add(
      fixture(
        { children: [a, b, c] },
        {
          [c]: { rules: [clause({ op: "all", args: [course(a), course(d)] })] },
        },
      ),
    );
    add(
      fixture(
        { children: [a, b, d, e] },
        { [a]: { credits: 3.5 }, options: { limit: 5, count: 2 } },
      ),
    );
    add(
      fixture(
        { children: [d, e] },
        { options: { count: 1, limit: 8, heavyLimit: 1 } },
      ),
    );
    add(
      fixture(
        { children: [a, b, c] },
        {
          [a]: { terms: ["1278"] },
          [b]: { terms: ["1282"] },
          [c]: { rules: [clause({ op: "any", args: [course(b), course(a)] })] },
        },
      ),
    );
    for (const priorCredits of [22, 24, 30]) {
      add(
        fixture(
          { children: [{ options: [a], title: "University Survey" }, b, c] },
          {
            [c]: {
              rules: [
                clause({ op: "standing" }, "prerequisite", {
                  text: "Prereq: Soph standing.",
                }),
              ],
            },
            options: { priorCredits },
          },
        ),
      );
    }
    for (const rule of [
      clause(course(a)),
      clause(course(a), "concurrent"),
      clause({ op: "permission" }),
      clause({ op: "standing" }, "prerequisite", {
        text: "Prereq: Soph standing.",
      }),
    ]) {
      add(
        record(
          fixture(
            { children: [a, b, c] },
            { [b]: { rules: [rule] }, options: { priorCredits: 27 } },
          ),
          b,
          "planned",
          "Autumn2027",
        ),
      );
    }
    const infeasibleFrom = problems.length;
    add(
      record(
        fixture({ children: [a, b] }, { [b]: { rules: [clause(course(a))] } }),
        b,
        "planned",
        "Spring2027",
      ),
    );
    add(
      record(
        fixture(
          { children: [a, b] },
          {
            [a]: { terms: ["1272"] },
            [b]: { rules: [clause(course(a), "concurrent")] },
          },
        ),
        b,
        "planned",
        "Autumn2027",
      ),
    );
    add(
      record(
        record(
          fixture(
            { children: [a, b] },
            { [b]: { rules: [clause(null, "exclusion", { mentions: [a] })] } },
          ),
          b,
          "planned",
          "Autumn2027",
        ),
        a,
        "completed",
        "Autumn2026",
      ),
    );
    const result = spawnSync(python, ["scripts/planning/verify_schedule.py"], {
      input: JSON.stringify(problems),
      encoding: "utf8",
      timeout: 50000,
    });
    assert.equal(result.status, 0, result.stderr);
    const solutions = JSON.parse(result.stdout);
    assert.equal(solutions.length, problems.length);
    for (const [index, problem] of problems.entries()) {
      const exact = solutions[index];
      if (index >= infeasibleFrom) {
        assert.equal(exact.status, "INFEASIBLE");
        assert.deepEqual(exact.proven, [false, false, false]);
        assert.ok(optimizePlacement(problem, 10000).conflicts?.length);
        assert.equal(validateAssignment(problem, {}), false);
        continue;
      }
      assert.equal(exact.status, "OPTIMAL");
      assert.deepEqual(exact.proven, [true, true, true]);
      const front = optimizePlacement(problem, 10000);
      assert.equal(front.limited, false);
      assert.deepEqual(
        [front.omitted, front.caution, front.score],
        [exact.omitted, exact.caution, exact.score],
        "fixture " + index,
      );
      assert.ok(validateAssignment(problem, exact.assignment));
      const production = optimizePlacement(
        problem,
        placementWidth(problem.variables.length),
      );
      assert.deepEqual(
        [
          production.requiredMissing,
          production.omitted,
          production.caution,
          production.score,
        ],
        [exact.requiredMissing, exact.omitted, exact.caution, exact.score],
      );
    }
  },
);

test(
  "CP-SAT preserves campus and slot identity, strict coverage, fixed terms and unsupported scopes",
  { skip: !python },
  () => {
    const p = studyProblems(
      fixture(
        { children: ["TEST 1001", "TEST 1002"] },
        { options: { count: 1, limit: 6 } },
      ),
    ).choices[0].problem;
    const [a, b] = p.variables;
    const [s] = a.slots;
    a.slots = [
      { ...s, amount: 4000000, campus: "COL", slotId: "large" },
      { ...s, campus: "MNS", slotId: "small" },
    ];
    b.slots[0].depends = [
      {
        op: "any",
        args: [
          { op: "course", code: a.code, order: "together" },
          { op: "review", message: "confirm" },
        ],
      },
    ];
    const strict = { ...p, mode: "strict" };
    const q = structuredClone(p);
    q.variables[1].slots[0].minPrior = 30000000;
    q.prior = 27000000;
    const priority = structuredClone(p);
    priority.capacity = 3000000;
    priority.variables[0].path = "degree/elective/0";
    const reverse = structuredClone(strict);
    reverse.variables[0].slots.forEach((x) => (x.beforeCreditOf = [b.code]));
    const cases = [
      strict,
      { ...strict, capacity: 5000000 },
      { ...p, capacity: 5000000 },
      q,
      { ...q, betweenTerms: [3000000] },
      priority,
      reverse,
      { ...p, guided: true },
      { ...p, existingMix: [] },
      { ...p, variables: Array(181).fill(a) },
      { ...p, capacity: 1e16 },
    ];
    const result = spawnSync(python, ["scripts/planning/verify_schedule.py"], {
      input: JSON.stringify(cases),
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    const [placed, failed, partial, low, prior, pref, before, ...unsupported] =
      JSON.parse(result.stdout);
    assert.equal(placed.status, "OPTIMAL");
    assert.equal(placed.campuses[a.code], "MNS");
    assert.equal(placed.slotIds[a.code], "small");
    assert.deepEqual(placed.assignment, { [a.code]: 0, [b.code]: 0 });
    assert.ok(validateAssignment(p, placed.assignment, placed.campuses));
    assert.equal(failed.status, "INFEASIBLE");
    assert.equal(partial.omitted, 1);
    assert.equal(low.omitted, 1);
    assert.equal(prior.omitted, 0);
    assert.equal(pref.requiredMissing, 0);
    assert.equal(pref.assignment[b.code], 0);
    assert.equal(before.status, "INFEASIBLE");
    for (const u of unsupported) assert.equal(u.status, "UNSUPPORTED");
    assert.ok(
      placed.stages.every((stage) => stage.proven && stage.branches >= 0),
    );
  },
);
