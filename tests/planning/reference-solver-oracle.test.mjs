import test from "node:test";
import assert from "node:assert/strict";
import { degreeCases, enumerateDegree } from "./oracle/degree.mjs";
import { checkDegreeCase } from "./oracle/degree-compare.mjs";

test("hand checks distinguish no full schedule, a single witness and tied alternatives", () => {
  const [f] = degreeCases(1, 1);
  f.terms = ["1272", "1278"];
  f.courses = [
    { code: "TEST 1001", credits: 3, slots: ["1272"] },
    { code: "TEST 1004", credits: 3, slots: ["1278"] },
  ];
  Object.assign(f, {
    take: 1,
    condition: "all",
    order: "before",
    refs: ["TEST 1001"],
    limit: 3,
  });
  const complete = () =>
    [...enumerateDegree(f).values()][0].filter((x) => !x.omitted);
  assert.deepEqual(
    complete().map((x) => x.assignment),
    [{ "TEST 1001": 0, "TEST 1004": 1 }],
  );
  f.order = "together";
  assert.equal(complete().length, 0);
  f.condition = "any";
  f.order = "by";
  f.courses[0].slots.push("1278");
  f.courses[1].slots.unshift("1272");
  f.courses.splice(1, 0, { code: "TEST 1002", credits: 3, slots: ["1272"] });
  f.refs.push("TEST 1002");
  assert.equal(
    [...enumerateDegree(f).values()].filter((rows) => rows[0].omitted === 0)
      .length,
    2,
  );
});
test("300 synthetic degree problems match every uncompiled alternative, placement and objective", () => {
  let n = 0,
    possible = 0;
  for (const f of degreeCases(20261223, 300)) {
    const result = checkDegreeCase(f);
    if (result.feasible) possible++;
    n++;
  }
  assert.equal(n, 300);
  assert.ok(possible > 0 && possible < n);
});
