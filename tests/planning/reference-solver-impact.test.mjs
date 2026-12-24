import test from "node:test";
import assert from "node:assert/strict";
import * as planner from "../../src/lib/planning/reference-solver.ts";
import {
  fixture,
  clause,
  course,
  record,
  rule,
} from "./reference-fixtures.mjs";
import { checkDegree } from "../../src/lib/planning/degree-check.ts";

const A = "TEST 1101",
  B = "TEST 2101",
  C = "TEST 3101",
  D = "TEST 1102";
const terms = ["1268", "1272", "1278", "1282", "1288"];
function chain(alt = false, count = 5) {
  const input = fixture(
    { children: [A, B, C] },
    {
      terms,
      [A]: { terms: ["1268", "1278"] },
      [B]: {
        terms: ["1272", "1282"],
        rules: [
          clause(alt ? { op: "any", args: [course(A), course(D)] } : course(A)),
        ],
      },
      [C]: { terms: ["1278", "1288"], rules: [clause(course(B))] },
      options: { count, start: "1268" },
    },
  );
  return alt ? record(input, D, "completed", "Spring2026") : input;
}
test("M01 a missed autumn delays the earliest complete route only inside a sufficient verified horizon", () => {
  const f = chain(),
    before = structuredClone(f);
  const result = planner.completionImpact(f, A, 0);
  assert.deepEqual(
    [result.current.term, result.later.term, result.delay],
    ["1278", "1288", 2],
  );
  assert.equal(result.current.proven, true);
  assert.deepEqual(result.changed.sort(), [A, B, C]);
  assert.deepEqual(f, before);
  const shorter = planner.completionImpact(chain(false, 3), A, 0);
  assert.equal(shorter.later.term, null);
  assert.equal(shorter.delay, null);
  const timeout = planner.completionImpact(f, A, 0, { nodes: 0 });
  assert.equal(timeout.delay, null);
  assert.equal(timeout.current.proven, false);
  const domains = planner.solveReference(f).timing;
  const start = domains.find((x) => x.code === A);
  assert.equal(start.latest, "1278");
  assert.equal(start.offerings, 2);
  assert.equal(start.slack, 2);
  assert.deepEqual(start.unlocks.sort(), [B, C]);
});
test("M02 an already completed alternative or another eligible route removes a predicted delay", () => {
  const f = chain(true);
  const result = planner.completionImpact(f, A, 0);
  assert.equal(result.delay, 0);
  assert.equal(result.current.term, "1278");
  assert.equal(result.later.term, "1278");
  assert.ok(
    !planner
      .solveReference(f)
      .timing.find((x) => x.code === A)
      .unlocks.includes(B),
  );
  const alt = fixture({ options: [A, D] }, { options: { count: 1 } });
  assert.equal(planner.completionImpact(alt, A, 0).delay, 0);
});
test("M03 strict cycles, by-cycles and substitutable edges have separate support", () => {
  function pair(kind, alt = false) {
    const f = fixture(
      { children: [A, B] },
      {
        [A]: {
          rules: [
            clause(
              alt ? { op: "any", args: [course(B), course(D)] } : course(B),
              kind,
            ),
          ],
        },
        [B]: { rules: [clause(course(A), kind)] },
      },
    );
    return alt ? record(f, D, "completed", "Autumn2026") : f;
  }
  const bad = planner.solveReference(pair("prerequisite"));
  assert.equal(bad.picks.length, 0);
  assert.ok(bad.timing.every((x) => x.strictCycle && x.offerings === 0));
  const by = planner.solveReference(pair("prerequisite_or_concurrent"));
  assert.equal(by.picks.length, 2);
  assert.equal(by.picks[0].term, by.picks[1].term);
  assert.ok(
    by.timing.every((x) => x.sameTerm.includes(A) && x.sameTerm.includes(B)),
  );
  const alternative = planner.solveReference(pair("prerequisite", true));
  assert.equal(alternative.picks.length, 2);
  assert.ok(alternative.timing.every((x) => !x.strictCycle));
});
test("M04 a mandatory pair and an existing credit only fit together at seven credits", () => {
  for (const limit of [5, 6, 7]) {
    const input = record(
      fixture(
        { children: [A, B, D] },
        {
          [A]: { rules: [clause(course(B), "concurrent")] },
          [B]: { rules: [clause(course(A), "concurrent")] },
          [D]: { credits: 1 },
          options: { count: 1, limit },
        },
      ),
      D,
      "planned",
      "Spring2027",
      1,
    );
    const r = planner.solveReference(input);
    assert.equal(r.picks.length, limit === 7 ? 2 : 0);
    assert.ok(r.timing.every((x) => x.offerings === Number(limit === 7)));
  }
});
test("M07 only prior credited hours prove standing, with projected support kept provisional", () => {
  const gate = {
    rules: [
      clause({ op: "standing" }, "prerequisite", {
        text: "Prereq: Soph standing.",
      }),
    ],
  };
  for (const past of [false, true]) {
    const f = fixture(
      { children: [A, B] },
      { [B]: gate, options: { count: 1, priorCredits: past ? 30 : 27 } },
    );
    if (past) record(f, A, "completed", "Autumn2026");
    assert.equal(
      planner.solveReference(f).picks.some((p) => p.code === B),
      past,
    );
  }
  const f = fixture(
    { children: [A, B] },
    {
      terms: ["1268", "1272"],
      [A]: { terms: ["1268"] },
      [B]: { ...gate, terms: ["1272"] },
      options: { start: "1278", count: 2, forecast: true, priorCredits: 27 },
    },
  );
  const forecast = planner.solveReference(f);
  assert.ok(forecast.picks.some((p) => p.code === B && p.credits === null));
  assert.equal(forecast.report.evidence.eligibility, "conditional");
  assert.equal(planner.completionImpact(f, A, 0).delay, null);
});
test("M08 campus-specific hours stay with the selected slot and unverified transfer remains conditional", () => {
  const f = fixture(
    { children: [A, B] },
    {
      campus: "MNS",
      [A]: { terms: ["1272"], credits: 4 },
      [B]: { terms: ["1278"] },
      options: { count: 2, limit: 4 },
    },
  );
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings.map((o) => ({
        ...o,
        campus: "COL",
        credits: 3,
        min: 3,
        max: 3,
        offering: "2",
      })),
    },
  ];
  f.options.degree = {
    entry: "1268",
    graduation: "1278",
    admission: "unsure",
    education: "legacy",
    move: "1278",
  };
  f.options.campuses = { 1278: "COL" };
  const r = planner.solveReference(f);
  assert.ok(
    r.picks.some(
      (p) =>
        p.code === A && p.campus === "MNS" && p.credits === 4 && p.conditional,
    ),
  );
  assert.ok(
    r.picks.some((p) => p.code === B && p.campus === "COL" && p.credits === 3),
  );
  assert.equal(r.report.evidence.eligibility, "conditional");
});
test("M09 eight terms of fourteen credits cannot provide 120", () => {
  const f = fixture(A, { options: { count: 8, limit: 14 } });
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    category: "major",
    college: "Example",
  });
  f.options.degree = {
    entry: "1272",
    graduation: "1308",
    education: "auto",
    admission: "admitted",
    target: 120,
    complete: true,
  };
  const r = planner.solveReference(f);
  assert.equal(r.budget.beyondCapacity, 8);
  assert.equal(r.terms.length, 8);
  assert.ok(r.terms.every((t) => t.load <= 14 && !t.term.endsWith("4")));
});
test("M12 a single course cannot silently satisfy three unrelated requirements", () => {
  const nodes = ["Major", "Minor", "GE"].map((title) => ({
    options: [A],
    title,
  }));
  for (const children of [nodes, nodes.toReversed()]) {
    const f = fixture({ children, rules: [rule("anyxof", 3)] });
    const r = planner.solveReference(f);
    assert.equal(r.picks.length, 1);
    assert.ok(r.gaps.length);
    assert.notEqual(r.report.evidence.eligibility, "confirmed");
    assert.ok(
      !checkDegree(f).some(
        (row) => row.state === "completed" && row.codes.includes(A),
      ),
    );
  }
});
