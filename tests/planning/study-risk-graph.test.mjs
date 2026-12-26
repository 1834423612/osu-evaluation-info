import test from "node:test";
import assert from "node:assert/strict";
import { fixture, course, clause, record } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { rankRiskWindows } from "../../src/lib/planning/study-risk-graph.ts";

const [a, b, c, d, e] = [
  "TEST 1101",
  "TEST 1202",
  "TEST 2103",
  "TEST 3104",
  "TEST 1105",
];
const terms = ["1272", "1278", "1282", "1288", "1292"];
function model(entries, options = {}) {
  return fixture(
    { children: Object.keys(entries) },
    {
      terms,
      options: { start: terms[0], count: terms.length, limit: 18, ...options },
      ...entries,
    },
  );
}
const offering = (at, rules = []) => ({
  terms: at.map((i) => terms[i]),
  rules,
});
const rows = (input, plan = solveReference(input)) =>
  rankRiskWindows(input, plan);
const find = (list, course) => list.find((x) => x.course === course);
test("W01 discrete spring opportunities use actual terms, including gaps and duplicates", () => {
  const input = model({
    [a]: offering([0, 2]),
    [b]: offering([1, 3], [clause(course(a))]),
    [c]: offering([2, 4], [clause(course(b))]),
  });
  const plan = solveReference(input),
    before = structuredClone({ input, plan });
  const ranked = rows(input, plan);
  assert.deepEqual(find(ranked, a).candidateTerms, ["1272", "1282"]);
  assert.deepEqual(find(ranked, a).locations, { 1272: ["COL"], 1282: ["COL"] });
  assert.deepEqual(find(ranked, a).chain, [a, b, c]);
  assert.deepEqual(find(ranked, a).affected, [b, c]);
  assert.equal(find(ranked, a).necessary, true);
  assert.equal(find(ranked, a).validatedTerms, undefined);
  assert.deepEqual(rows(input, { ...plan, timing: undefined }), ranked);
  assert.deepEqual({ input, plan }, before);
});
test("W02 duplicate sections and two locations share one window, even without a solver witness", () => {
  const input = model({ [a]: offering([0, 2]) });
  const row = input.catalog.offerings[0];
  input.options.regional = ["MNS"];
  input.tree.program.campuses.push("MNS");
  input.catalog.offerings.push({ ...row, offering: "2" });
  input.catalogs = [
    { ...input.catalog, campus: "MNS", offerings: [{ ...row, campus: "MNS" }] },
  ];
  const preview = {
    picks: [
      { code: a, path: "0.000001", campus: "COL", term: terms[0], credits: 3 },
    ],
    terms: terms.map((term) => ({ term })),
  };
  const x = find(rows(input, preview), a);
  assert.deepEqual(x.candidateTerms, ["1272", "1282"]);
  assert.deepEqual(x.locations, { 1272: ["COL", "MNS"], 1282: ["COL"] });
  input.catalogs[0].publication = "stale";
  assert.deepEqual(find(rows(input, preview), a).locations["1272"], ["COL"]);
  assert.deepEqual(rows({}, { picks: [] }), []);
});
test("W03 a strict cycle has no candidate terms and no invented occurrence", () => {
  const input = model({
    [a]: { rules: [clause(course(b))] },
    [b]: { rules: [clause(course(a))] },
  });
  const preview = solveReference(input);
  assert.equal(preview.picks.length, 0);
  const cycle = rows(input, preview);
  assert.equal(cycle.length, 2);
  for (const x of cycle) {
    assert.equal(x.cycle, true);
    assert.deepEqual(x.candidateTerms, []);
    assert.equal(x.term, "");
    assert.deepEqual(x.group, [a, b]);
    assert.deepEqual(x.chain, x.course === a ? [a, b, a] : [b, a, b]);
  }
});
test("W04 concurrent and mutual by require a common window while one-way by permits an earlier term", () => {
  for (const kind of ["concurrent", "prerequisite_or_concurrent"]) {
    const input = model({
      [a]: offering([0, 1], [clause(course(b), kind)]),
      [b]: offering([1, 2], [clause(course(a), kind)]),
    });
    const pair = rows(input);
    for (const x of pair) {
      assert.deepEqual(x.group, [a, b]);
      assert.ok(!x.cycle);
      assert.deepEqual(x.candidateTerms, [terms[1]]);
    }
  }
  const by = model({
    [a]: offering([0, 1, 2]),
    [b]: offering([1], [clause(course(a), "prerequisite_or_concurrent")]),
  });
  const before = model({
    [a]: offering([0, 1, 2]),
    [b]: offering([1], [clause(course(a))]),
  });
  assert.deepEqual(find(rows(by), a).candidateTerms, terms.slice(0, 2));
  assert.deepEqual(find(rows(before), a).candidateTerms, terms.slice(0, 1));
  assert.deepEqual(find(rows(by), a).group, [a]);
});
test("W05 only common OR dependencies propagate to the target, including a completed alternative", () => {
  const expr = {
    op: "any",
    args: [
      { op: "all", args: [course(a), course(b)] },
      { op: "all", args: [course(a), course(c)] },
    ],
  };
  const input = model({
    [a]: offering([0]),
    [b]: offering([0]),
    [c]: offering([0]),
    [d]: offering([1], [clause(expr)]),
  });
  const list = rows(input);
  assert.deepEqual(find(list, a).affected, [d]);
  assert.deepEqual(find(list, b).affected, []);
  assert.deepEqual(find(list, c).affected, []);
  const fixed = record(
    model({
      [a]: offering([0]),
      [b]: offering([1], [clause({ op: "any", args: [course(a), course(e)] })]),
    }),
    e,
    "completed",
    "Autumn2026",
  );
  assert.deepEqual(find(rows(fixed), a).affected, []);
  const manual = model({
    [a]: offering([0]),
    [b]: offering(
      [1],
      [clause(null, "prerequisite", { mentions: [a], parse: "unparsed" })],
    ),
  });
  assert.deepEqual(find(rows(manual), a).affected, []);
});
test("W06 the later of two feeder courses outranks the earlier branch and a flexible elective", () => {
  const input = model({
    [a]: offering([0]),
    [b]: offering([2]),
    [c]: offering([3], [clause(course(a)), clause(course(b))]),
    [d]: offering([4], [clause(course(c))]),
  });
  const ranked = rows(input);
  assert.equal(ranked[0].course, b);
  assert.deepEqual(ranked[0].chain, [b, c, d]);
  assert.deepEqual(ranked[0].affected, [c, d]);
  assert.deepEqual(find(ranked, a).chain, [a, c, d]);
  const choice = fixture(
    { options: [a, e] },
    { terms, options: { start: terms[0], count: terms.length } },
  );
  assert.equal(rows(choice)[0].necessary, false);
});
test("W07 removing a duplicate edge leaves the shortest influence chain and stable public order", () => {
  const input = model({
    [a]: offering([0]),
    [b]: offering([1], [clause(course(a))]),
    [c]: offering([4], [clause(course(a)), clause(course(b))]),
  });
  const preview = solveReference(input);
  const list = rows(input, preview);
  assert.deepEqual(find(list, a).chain, [a, c]);
  assert.deepEqual(find(list, a).affected, [b, c]);
  assert.deepEqual(
    rows(input, { ...preview, picks: [...preview.picks].reverse() }),
    list,
  );
});

test("W08 equivalent regional offerings survive slot deduplication only if opted in and eligible", () => {
  const input = model({ [a]: offering([1]) });
  const row = input.catalog.offerings[0];
  input.tree.program.campuses.push("MNS", "LMA");
  input.catalogs = ["MNS", "LMA"].map((campus) => ({
    ...input.catalog,
    campus,
    offerings: [{ ...row, campus }],
  }));
  assert.deepEqual(rows(input)[0].locations, { 1278: ["COL"] });
  input.options.regional = ["MNS", "LMA"];
  assert.deepEqual(rows(input)[0].locations, { 1278: ["COL", "LMA", "MNS"] });
  input.catalogs[1].offerings[0].verifiedRules = false;
  assert.deepEqual(rows(input)[0].locations, { 1278: ["COL", "MNS"] });
  input.catalogs[0].offerings[0].rules = [clause(course(e))];
  assert.deepEqual(rows(input)[0].locations, { 1278: ["COL"] });
});
test("W09 independently enumerate every three-term offering subset for two-course relations", () => {
  const subsets = Array.from({ length: 7 }, (_, i) =>
    [0, 1, 2].filter((slot) => (i + 1) & (1 << slot)),
  );
  const relations = [
    ["prerequisite", (x, y) => x < y],
    ["prerequisite_or_concurrent", (x, y) => x <= y],
    ["concurrent", (x, y) => x === y],
  ];
  let checked = 0;
  for (const [kind, accepts] of relations)
    for (const left of subsets)
      for (const right of subsets) {
        const pairs = left.flatMap((x) =>
          right.filter((y) => accepts(x, y)).map((y) => [x, y]),
        );
        if (!pairs.length) continue;
        const input = model(
          {
            [a]: offering(left),
            [b]: offering(right, [clause(course(a), kind)]),
          },
          { count: 3 },
        );
        const list = rows(input);
        for (const [at, code] of [a, b].entries()) {
          const want = [
            ...new Set(pairs.map((pair) => terms[pair[at]])),
          ].sort();
          assert.deepEqual(
            find(list, code).candidateTerms,
            want,
            JSON.stringify({ left, right, kind, code }),
          );
        }
        checked++;
      }
  assert.ok(checked >= 100);
});
test("W10 stale or swapped witnesses cannot revive candidate terms", () => {
  const input = model({ [a]: offering([0, 1]), [b]: offering([2]) });
  const preview = solveReference(input);
  for (const patch of [
    { width: 0 },
    { policy: "old" },
    { route: "unrelated" },
    { assignment: "unrelated" },
    { publication: "old" },
  ]) {
    assert.deepEqual(
      rows(input, { ...preview, witness: { ...preview.witness, ...patch } }),
      [],
    );
  }
  input.options.limit++;
  assert.deepEqual(rows(input, preview), []);
});
test("W11 a temporal domain is not proof that the full schedule fits", () => {
  const input = model(
    { [a]: offering([0, 1]), [b]: offering([0]) },
    { limit: 3, count: 2 },
  );
  const preview = solveReference(input);
  const windows = rows(input, preview);
  const first = find(windows, a);
  assert.deepEqual(first.candidateTerms, terms.slice(0, 2));
  assert.equal(first.term, terms[1]);
  assert.equal(first.latestWitness, undefined);
  assert.equal(windows[0].course, b);
});
test("W12 branch-specific offerings never create a mandatory dependency", () => {
  const input = model({
    [a]: offering([0]),
    [b]: offering([1, 2], [clause(course(a))]),
  });
  input.catalog.offerings.find(
    (r) => r.code === b && r.term === terms[2],
  ).rules = [];
  assert.deepEqual(find(rows(input), a).affected, []);
});

test("W13 active alternatives explain a conditional two-step chain without removing later windows", () => {
  const either = (...codes) => ({ op: "any", args: codes.map(course) });
  const input = model({
    [a]: offering([0, 2, 4]),
    [b]: offering([1, 3], [clause(either(a, e))]),
    [c]: offering([2, 4], [clause(either(b, d))]),
  });
  const plan = solveReference(input);
  assert.deepEqual(plan.picks.find((p) => p.code === b).prerequisites, [a]);
  assert.deepEqual(plan.picks.find((p) => p.code === c).prerequisites, [b]);
  const graph = rows(input, plan);
  assert.deepEqual(find(graph, a).chain, [a, b, c]);
  assert.equal(find(graph, a).conditionalChain, true);
  assert.deepEqual(find(graph, a).affected, [b, c]);
  assert.deepEqual(find(graph, a).candidateTerms, [
    terms[0],
    terms[2],
    terms[4],
  ]);
  assert.equal(find(graph, b).conditionalChain, true);
  assert.ok(!find(graph, c).conditionalChain);
});
