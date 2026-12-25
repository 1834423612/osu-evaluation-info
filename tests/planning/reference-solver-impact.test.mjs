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
import { counterfactual } from "../../src/lib/planning/study-counterfactual.ts";
import { probeRisks } from "../../src/lib/planning/study-risk.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
test("B04 | missed blocks all earlier windows while prospective exclusion allows them", () => {
  const f = chain(),
    base = planner.solveReference(f),
    before = structuredClone(f);
  const event = { code: A, term: "1278" };
  const planned = counterfactual(f, base, { ...event, kind: "excludeTerm" });
  assert.equal(planned.preview.picks.find((p) => p.code === A).term, "1268");
  const lost = counterfactual(f, base, { ...event, kind: "missed" });
  assert.ok(!lost.preview.picks.some((p) => p.code === A && p.term <= "1278"));
  assert.equal(lost.provenDelayTerms, null);
  assert.deepEqual(f, before);
});
test("A09 | missed last spring in four terms, six-term witness, no fabricated summer", () => {
  const ts = ["1288", "1292", "1298", "1302", "1308", "1312"];
  const f = fixture(
    { children: [A, B, C, D] },
    {
      terms: ts,
      [A]: { terms: ["1292", "1302"] },
      [B]: { terms: ["1298", "1308"], rules: [clause(course(A))] },
      [C]: { terms: ["1302", "1312"], rules: [clause(course(B))] },
      [D]: { terms: ["1288", "1298"] },
      options: { start: "1288", count: 4 },
    },
  );
  const p = planner.solveReference(f);
  const event = { code: A, term: "1292", kind: "missed", cause: "failed" };
  const q = counterfactual(f, p, event);
  assert.ok(["incomplete", "proved_no_in_horizon"].includes(q.outcome));
  assert.equal(q.provenDelayTerms, null);
  const r = counterfactual(f, p, event, { extend: true });
  assert.equal(r.outcome, "witness_later");
  assert.equal(r.lastTerm, "1312");
  assert.equal(r.provenDelayTerms, 2);
  assert.equal(
    r.preview.picks.find((x) => x.code === D).term,
    p.picks.find((x) => x.code === D).term,
  );
  assert.equal(r.preview.picks.find((x) => x.code === A).term, "1302");
  assert.equal(
    r.preview.terms.some((t) => t.term.endsWith("4")),
    false,
  );
  assert.equal(r.input.options.count, 6);
  const z = counterfactual(f, p, event, { deadline: 0, extend: true });
  assert.equal(z.provenDelayTerms, null);
  assert.equal(z.outcome, "incomplete");
  assert.throws(
    () => planner.applyReferenceSchedule(r.input, r.preview, () => "new"),
    /invalid_placement/,
  );
});
test("B04 | lost offering leaves same-term second site and forceTerm revalidates prerequisites", () => {
  const f = fixture(
    { children: [A, B] },
    { [B]: { rules: [clause(course(A))] }, options: { regional: ["MNS"] } },
  );
  f.tree.program.campuses.push("MNS");
  f.catalogs = [
    {
      ...f.catalog,
      campus: "MNS",
      offerings: f.catalog.offerings.map((r) => ({ ...r, campus: "MNS" })),
    },
  ];
  const p = planner.solveReference(f);
  const t = p.picks.find((x) => x.code === A).term;
  const q = counterfactual(f, p, {
    kind: "lostOffering",
    code: A,
    term: t,
    campus: "COL",
  });
  assert.equal(q.outcome, "witness_on_time");
  assert.ok(
    q.preview.picks.every(
      (x) => x.code !== A || x.campus !== "COL" || x.term !== t,
    ),
  );
  const y = counterfactual(f, p, {
    kind: "forceTerm",
    code: B,
    term: t,
    campus: "COL",
  });
  assert.notEqual(y.outcome, "witness_on_time");
  const z = counterfactual(f, p, {
    kind: "forceTerm",
    code: A,
    term: "1272",
    campus: "MNS",
  });
  assert.equal(z.preview.picks.find((x) => x.code === A).campus, "MNS");
});
test("B04 | missed co-requisite group moves together, future locks are explicit and prior attempts survive", () => {
  const f = fixture(
    { children: [A, B] },
    {
      [A]: { rules: [clause(course(B), "concurrent")] },
      [B]: { rules: [clause(course(A), "concurrent")] },
    },
  );
  const p = planner.solveReference(f);
  const q = counterfactual(f, p, {
    code: A,
    term: p.picks[0].term,
    kind: "missed",
    cause: "withdrawn",
  });
  assert.equal(q.outcome, "witness_on_time");
  assert.ok(q.preview.picks.every((x) => x.term > p.picks[0].term));
  const h = record(
    record(fixture(A), A, "failed", "Autumn2026"),
    A,
    "planned",
    "Spring2027",
  );
  const before = structuredClone(h),
    base = planner.solveReference(h);
  const target = { code: A, term: "1272" };
  assert.equal(
    counterfactual(h, base, { ...target, kind: "missed" }).reason,
    "locked",
  );
  const copy = counterfactual(h, base, { ...target, kind: "removePin" });
  assert.equal(
    copy.input.plan.semesters
      .flatMap((s) => s.courses)
      .filter((x) => x.status === "failed").length,
    1,
  );
  assert.deepEqual(h, before);
});
test("A08 | specialization does not reset admission and degree forecasts never prove a delay", () => {
  const f = chain();
  f.options.degree = {
    entry: "1268",
    graduation: "1288",
    education: "legacy",
    admission: "admitted",
    complete: false,
  };
  const p = planner.solveReference(f);
  const q = counterfactual(f, p, {
    kind: "admissionDelayed",
    code: B,
    term: "1272",
    to: "1282",
    milestone: "specialization",
  });
  assert.equal(q.input.options.degree.admission, "admitted");
  assert.equal(q.input.options.specialization, "1282");
  assert.equal(q.provenDelayTerms, null);
  const m = counterfactual(f, p, { kind: "missed", code: A, term: "1268" });
  assert.equal(m.provenDelayTerms, null);
});
test("A15 | bounded automatic probes, linked v2, expired job and stale input fail closed", () => {
  const f = chain(),
    p = planner.solveReference(f);
  const risks = probeRisks(f, p, { deadline: performance.now() + 1400 });
  assert.ok(risks.length > 0 && risks.length <= 3);
  const d = studyExportV2(f, { ...p, risks }, "zh");
  assert.equal(d.risks.length, risks.length);
  assert.ok(!JSON.stringify(d).includes(risks[0].key));
  const short = probeRisks(f, p, {
    request: { event: { kind: "missed", code: A, term: "1268" } },
    deadline: 0,
  })[0];
  assert.equal(short.outcome, "incomplete");
  assert.equal(short.provenDelayTerms, null);
  f.options.limit = 12;
  assert.throws(() => probeRisks(f, p, {}), /stale_preview/);
});
test("A09 | a negative proof is scoped to a closed published model, never an exhausted or ambiguous one", () => {
  const f = fixture(
    { children: [A, B] },
    { options: { count: 2, limit: 3 }, [B]: { rules: [clause(course(A))] } },
  );
  const p = planner.solveReference(f);
  const e = { kind: "missed", term: "1272", code: A };
  const q = counterfactual(f, p, e);
  assert.equal(q.outcome, "proved_no_in_horizon");
  assert.equal(q.provenDelayTerms, null);
  const s = counterfactual(f, p, e, { nodes: 0 });
  assert.equal(s.outcome, "incomplete");
  f.catalog.offerings.find(
    (x) => x.code === A && x.term === "1278",
  ).verifiedRules = false;
  assert.equal(
    counterfactual(f, planner.solveReference(f), e).outcome,
    "incomplete",
  );
});
test("A09 | a missed elective keeps alternative routes and a rejected offering is site-specific", () => {
  const f = fixture(
    { options: [A, D] },
    {
      [A]: { terms: ["1272"] },
      [D]: { terms: ["1278"] },
      options: { count: 2 },
    },
  );
  const p = planner.solveReference(f);
  assert.equal(p.picks[0].code, A);
  const q = counterfactual(f, p, { kind: "missed", term: "1272", code: A });
  assert.equal(q.outcome, "witness_on_time");
  assert.equal(q.preview.picks[0].code, D);
  assert.equal(q.preview.picks[0].term, "1278");
});

test("A09 | a forced elective cannot prove an earlier finish by substituting a different course", () => {
  const f = fixture(
    { options: [A, D] },
    { [A]: { credits: 1 }, [D]: { terms: ["1272"] } },
  );
  const p = planner.solveReference(f);
  assert.equal(p.picks[0].term, "1272");
  const event = { kind: "forceTerm", code: A, term: "1288", campus: "COL" };
  const result = counterfactual(f, p, event);
  assert.equal(result.outcome, "witness_on_time");
  assert.equal(result.lastTerm, "1288");
  assert.equal(result.preview.picks[0].code, A);
  assert.equal(result.provenDelayTerms, 3);
});

test("A09 | forcing only the term keeps the chosen elective on the route", () => {
  const f = fixture({ options: [A, D] }, { [D]: { terms: ["1272"] } });
  const result = counterfactual(f, planner.solveReference(f), {
    kind: "forceTerm",
    code: A,
    term: "1288",
  });
  assert.equal(result.outcome, "witness_on_time");
  assert.equal(result.preview.picks[0].code, A);
  assert.equal(result.lastTerm, "1288");
  assert.equal(result.provenDelayTerms, 3);
});

test("A09 | a campus-specific witness cannot inherit an alternate route's completion proof", () => {
  const f = fixture(
    { options: [A, D] },
    {
      [A]: { credits: 1 },
      [D]: { terms: ["1272"] },
      options: { regional: ["MNS"] },
    },
  );
  f.tree.program.campuses.push("MNS");
  f.catalogs = [
    {
      ...f.catalog,
      campus: "MNS",
      offerings: f.catalog.offerings.map((r) => ({ ...r, campus: "MNS" })),
    },
  ];
  const result = counterfactual(f, planner.solveReference(f), {
    kind: "forceTerm",
    code: A,
    term: "1288",
    campus: "MNS",
  });
  assert.equal(result.outcome, "witness_on_time");
  assert.equal(result.preview.picks[0].campus, "MNS");
  assert.equal(result.lastTerm, "1288");
  assert.equal(result.provenDelayTerms, null);
});

test("A09 | both timing proofs respect an existing elective lock", () => {
  for (const pin of [
    { kind: "term", code: A, term: "1288" },
    { kind: "place", code: A, term: "1288", campus: "COL", from: "1272" },
    { kind: "campus", code: A, campus: "COL" },
  ]) {
    const f = fixture(
      { children: [{ options: [A, D] }, B] },
      {
        [A]: { terms: ["1288"] },
        [D]: { terms: ["1272"] },
        [B]: { terms: ["1272", "1278"] },
        options: { adjustments: [pin] },
      },
    );
    const base = planner.solveReference(f);
    const result = counterfactual(f, base, {
      kind: "excludeTerm",
      code: B,
      term: "1272",
    });
    assert.equal(result.outcome, "witness_on_time");
    assert.equal(result.lastTerm, "1288");
    assert.equal(result.provenDelayTerms, pin.kind === "campus" ? null : 0);
  }
});

test("direct timing never uses an unpinned alternative as proof for a pinned course", () => {
  const input = fixture(
    { options: [A, D] },
    {
      [A]: { terms: ["1288"] },
      [D]: { terms: ["1272"] },
      options: { adjustments: [{ kind: "term", code: A, term: "1288" }] },
    },
  );
  const { current, later, delay } = planner.completionImpact(input, A, 3);
  assert.ok(!current.proven || current.placement[A] === "1288");
  assert.equal(later.proven, false);
  assert.equal(delay, null);
});
test("direct timing cannot prove an earliest term when an alternative has unknown credits", () => {
  const f = fixture(
    { options: [A, D] },
    {
      [A]: { terms: ["1278", "1288"] },
      [D]: { terms: ["1272"], status: "variable" },
    },
  );
  const result = planner.completionImpact(f, A, 1);
  assert.equal(result.current.proven, false);
  assert.equal(result.delay, null);
});
test("A09 | an uncertain alternate blocks both negative and earliest-end proofs", () => {
  for (const alternate of [
    { verifiedRules: false },
    { status: "variable" },
    { min: 2 },
    { terms: ["1278", "1278"] },
  ]) {
    for (const later of [false, true]) {
      const f = fixture(
        { options: [A, D] },
        {
          [A]: { terms: later ? ["1272", "1288"] : ["1272"] },
          [D]: { terms: ["1278"], ...alternate },
        },
      );
      const result = counterfactual(f, planner.solveReference(f), {
        kind: "missed",
        code: A,
        term: "1272",
      });
      assert.equal(result.outcome, later ? "witness_on_time" : "incomplete");
      assert.equal(result.lastTerm, later ? "1288" : null);
      assert.equal(result.provenDelayTerms, null);
    }
  }
});
