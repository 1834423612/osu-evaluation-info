import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fixture, course, clause, record } from "./reference-fixtures.mjs";
import { studyProblems } from "../../src/lib/planning/reference-solver.ts";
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
      const model = studyProblems(input).choices[0].problem;
      problems.push(model);
    }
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
    }
  },
);
