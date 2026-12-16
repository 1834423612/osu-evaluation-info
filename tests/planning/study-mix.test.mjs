import assert from "node:assert/strict";
import test from "node:test";
import { createMixCost } from "../../src/lib/planning/study-mix.ts";
import { domains } from "../../src/lib/planning/study-preferences.ts";

function score(problem) {
  const cost = createMixCost({
    base: [{}, {}],
    existingMix: [],
    guided: true,
    ...problem,
  });
  return (first) =>
    cost(
      Object.fromEntries(
        problem.variables.map((v, i) => [
          v.code,
          { at: first.includes(i) ? 0 : 1, areas: v.areas ?? [] },
        ]),
      ),
    );
}

test("when credit and difficulties tie, keep program progress in each term instead of parking every elective in one term", () => {
  const variables = [
    "ART",
    "BUS",
    "CHEM",
    "DANCE",
    "ENG",
    "GEOG",
    "HIST",
    "JS",
  ].map((s, i) => ({
    code: s + " 3100",
    path: i < 4 ? "0.000001" : "degree/elective/" + i,
  }));
  const cost = score({ variables });
  assert.ok(cost([0, 1, 4, 5]) < cost([0, 1, 2, 3]));
  const standalone = score({ variables, guided: false });
  assert.equal(standalone([0, 1, 4, 5]), standalone([0, 1, 2, 3]));
});
test("fixed electives and labs contribute to the appropriate kind of workload", () => {
  const variables = ["ART", "BUS", "CHEM", "DANCE"].map((s, i) => ({
    code: s + " 3100",
    path: i < 2 ? "0.000001" : "degree/elective/" + i,
  }));
  const cost = score({
    variables,
    existingMix: [
      { at: 0, code: "PSYCH 1000", role: "breadth" },
      { at: 1, code: "SCI 2100", role: "program" },
    ],
  });
  assert.ok(cost([0, 2]) < cost([2, 3]));
  for (const area of domains) {
    const size = 6;
    const courses = Array.from({ length: size }, (_, i) => ({
      code: "SUB" + i + " 2200",
      path: "0",
      areas: i < 3 ? [area] : [],
    }));
    const mix = score({ variables: courses });
    assert.ok(mix([0, 1, 3]) < mix([0, 1, 2]), area);
  }
});

test("prefer an available intermediate class before advanced work in that subject, only as a tie breaker", () => {
  const variables = ["ART 2210", "ART 3488", "CSE 3121", "DANCE 3456"].map(
    (code) => ({ code, path: "0.000001" }),
  );
  const cost = score({ variables, fixed: {} });
  assert.ok(cost([0, 2]) < cost([1, 2]));
  const prior = score({ variables, fixed: { "ART 2160": -1 } });
  assert.equal(prior([0, 2]), prior([1, 2]));
  const other = score({
    variables: variables.map((v) =>
      v.code === "ART 2210" ? { ...v, path: "degree/elective/1" } : v,
    ),
  });
  assert.equal(other([0, 2]), other([1, 2]));
});

test("a reserved senior project and a second project are easier in separate terms", () => {
  const cost = createMixCost({
    base: [{}, {}],
    existingMix: [{ at: 0, code: "ABC 4120", project: true }],
    guided: true,
    variables: [{ code: "XYZ 4300", path: "0" }],
  });
  assert.ok(
    cost({ "XYZ 4300": { at: 0, project: true } }) >
      cost({ "XYZ 4300": { at: 1, project: true } }),
  );
});
test("a flexible language sequence can start later without unnecessary gaps, ignoring an optional summer", () => {
  const cost = createMixCost({
    base: Array.from({ length: 6 }, () => ({})),
    summers: [2],
    existingMix: [],
    guided: true,
    variables: ["SPANISH 1102", "SPANISH 1101"].map((code) => ({
      code,
      path: "degree/F8",
    })),
  });
  const pair = (a, b) =>
    cost({ "SPANISH 1101": { at: a }, "SPANISH 1102": { at: b } });
  assert.equal(pair(0, 1), pair(1, 3));
  assert.ok(pair(3, 4) < pair(0, 3));
});
