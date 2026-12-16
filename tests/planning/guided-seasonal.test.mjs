import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  clause,
  course,
  rule,
  record,
} from "./reference-fixtures.mjs";
import { literalLists } from "../../src/lib/planning/guided-sequence.ts";
import { dependencies } from "../../src/lib/planning/reference-optimizer.ts";
import {
  solveReference,
  studyProblems,
} from "../../src/lib/planning/reference-solver.ts";

test("an Oxford comma in a simple list of requirements keeps every listed dependency", () => {
  const mentions = [
    "TEST 2010",
    "TEST 2020",
    "TEST 2030",
    "TEST 2040",
    "TEST 2050",
  ];
  const rule = {
    kind: "prerequisite",
    text: "Prereq: Test 2010, 2020, and 2030; and 2040 or 2050.",
    mentions,
    parse: "mentions_only",
    expression: null,
  };
  const list = literalLists("TEST 3000", rule, "before", new Set(mentions));
  assert.deepEqual(list.flatMap(dependencies), mentions);
  assert.equal(list.at(-1).op, "any");
});

test("prefer an approved alternative which supports both seasons of a later requirement", () => {
  const all = ["TEST 1220", "TEST 2330"];
  const input = fixture(
    {
      children: [
        {
          title: "Ethics",
          options: all,
          rules: [rule("xfromcourseset", 1, "courses")],
        },
        "TEST 4000",
        "TEST 4100",
      ],
    },
    {
      "TEST 4000": { rules: [clause({ op: "any", args: all.map(course) })] },
      "TEST 4100": { rules: [clause(course("TEST 4000"))] },
    },
  );
  input.options.degree = {
    entry: "1268",
    graduation: "1288",
    admission: "admitted",
    education: "auto",
  };
  for (const r of input.catalog.offerings)
    if (r.code === "TEST 4000" && r.term.endsWith("2"))
      r.rules = [clause(course(all[1]))];
  const p = studyProblems(input).profile;
  assert.ok(p.estimates.get(all[1]).rank < p.estimates.get(all[0]).rank);
  const outcome = solveReference(input);
  assert.ok(outcome.picks.some((r) => r.code === "TEST 2330"));
  assert.ok(!outcome.picks.some((r) => r.code === "TEST 1220"));
  // A forecast cannot replace a completed approved course.
  record(input, all[0], "completed", "Autumn2026", 3);
  assert.ok(!solveReference(input).picks.some((p) => all.includes(p.code)));
});
