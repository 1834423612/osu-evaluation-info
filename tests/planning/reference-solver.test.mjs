import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  rule,
  course,
  clause,
  record,
} from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
  planningHorizon,
} from "../../src/lib/planning/reference-solver.ts";
import { boardCourses } from "../../src/lib/planning/workspace.ts";
import { removeSnapshot } from "../../src/lib/planning/snapshots.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { genericRequirementTemplates } from "../../src/lib/planning/generic-template.ts";
import { projectOfferings } from "../../src/lib/planning/reference-offerings.ts";
import { projectNodes } from "../../src/lib/planning/reference-database.ts";
const codes = (s) => s.picks.map((p) => p.code).sort();
const term = (s, code) => s.picks.find((p) => p.code === code)?.term;
const M = "MATH 1151",
  N = "MATH 1152",
  D = "MATH 2366",
  A = "CSE 1223",
  B = "CSE 2123",
  C = "CSE 3241";
test("scope and published semester identity are enforced", () => {
  assert.deepEqual(planningHorizon("1272", 5, false), [
    "1272",
    "1278",
    "1282",
    "1288",
    "1292",
  ]);
  assert.deepEqual(planningHorizon("1274", 4, true), [
    "1274",
    "1278",
    "1282",
    "1284",
  ]);
  assert.throws(() => planningHorizon("1279", 3, false));
  for (const override of [
    { edition: "bad" },
    { versionId: 3 },
    { programId: 33 },
    { status: "unavailable" },
  ]) {
    const f = fixture(M);
    Object.assign(f.catalog, override);
    assert.throws(() => solveReference(f));
  }
  const f = fixture(M);
  f.tree.program.hold = true;
  assert.throws(() => solveReference(f));
});
test("all/any, completed evidence and prior-only edges. Failed and option rows cannot unlock a prerequisite", () => {
  const exp = {
    op: "all",
    args: [{ op: "any", args: [course(B), course("CSE 2231")] }, course(D)],
  };
  const base = fixture(
    { children: [A, B, D, C] },
    {
      [B]: { rules: [clause(course(A))] },
      [C]: { rules: [clause(exp)] },
    },
  );
  record(base, D, "completed");
  record(base, A, "failed", "Autumn2026");
  record(base, B, "completed", null, 3, { evidenceRole: "option" });
  const result = solveReference(base);
  assert.deepEqual(codes(result), [A, B, C]);
  assert.ok(
    term(result, A) < term(result, B) && term(result, B) < term(result, C),
  );
  assert.equal(result.gaps.length, 0);
  assert.deepEqual(solveReference(base), result);
  const alt = record(
    fixture(C, { [C]: { rules: [clause(exp)] } }),
    "CSE 2231",
    "completed",
  );
  assert.deepEqual(codes(solveReference(alt)), []);
  record(alt, D, "completed");
  assert.deepEqual(codes(solveReference(alt)), [C]);
});
test("choose two electives for six credits even when anyxof is one, skip checks and avoid duplicate counting", () => {
  const pool = {
    children: [A, B, C],
    rules: [rule("anyxof", 1), rule("minxunits", 6, "credits")],
  };
  const f = fixture({
    children: [
      pool,
      A,
      { check: true, options: [M], title: "Minimum residence" },
    ],
  });
  const s = solveReference(f);
  assert.deepEqual(codes(s), [A, B, C]);
  assert.ok(s.checks.some((c) => c.title === "Minimum residence"));
  const impossible = fixture({ children: [A, A] });
  const partial = solveReference(impossible);
  assert.equal(codes(partial).length, 1);
  assert.ok(partial.gaps.length > 0);
  const checked = fixture({ children: [pool, { options: [N], review: true }] });
  record(checked, B, "completed");
  const result = solveReference(checked);
  assert.equal(result.picks.length, 1);
  assert.ok(!codes(result).includes(N) && !codes(result).includes(B));
});
test("mutual corequisites are co-placed or withheld; strict cycles and exclusions have no false solution", () => {
  const pair = (kind, limit = 7) =>
    fixture(
      { children: [A, B] },
      {
        [A]: { rules: [clause(course(B), kind)] },
        [B]: { rules: [clause(course(A), kind)] },
        options: { limit },
      },
    );
  const supported = solveReference(pair("concurrent"));
  assert.equal(supported.picks.length, 2);
  assert.equal(term(supported, A), term(supported, B));
  assert.equal(solveReference(pair("concurrent", 5)).picks.length, 0);
  assert.equal(solveReference(pair("prerequisite")).picks.length, 0);
  const clash = fixture(
    { children: [A, B] },
    { [B]: { rules: [clause(null, "exclusion", { mentions: [A] })] } },
  );
  assert.equal(solveReference(clash).picks.length, 1);
  record(clash, A, "completed");
  assert.deepEqual(codes(solveReference(clash)), []);
});
test("an alternative is a choice, minimum group counts survive, and grade or placement conditions remain visible", () => {
  const f = fixture(
    { children: [M, N, D], rules: [rule("anyxof", 2)] },
    {
      [M]: { rules: [clause({ op: "placement" })] },
      [N]: {
        rules: [clause({ op: "minimum_grade", arg: course(M), grade: "C" })],
      },
      [D]: { terms: [] },
    },
  );
  const result = solveReference(f);
  assert.deepEqual(codes(result), [M, N]);
  assert.ok(term(result, M) < term(result, N));
  assert.ok(result.picks.every((p) => p.review.length > 0));
  const only = fixture(N, {
    [N]: {
      rules: [clause({ op: "minimum_grade", arg: course(M), grade: "B" })],
    },
  });
  assert.deepEqual(codes(solveReference(only)), []);
});
test("existing term, focus and unit bounds are hard constraints, external enrollment status is conditional", () => {
  const f = fixture(
    { children: [M, N, A, B] },
    {
      [M]: { credits: 5 },
      [N]: { credits: 5 },
      options: { count: 2, limit: 8 },
    },
  );
  const s = solveReference(f);
  assert.equal(s.picks.length, 4);
  assert.notEqual(term(s, M), term(s, N));
  assert.deepEqual(
    s.terms.map((t) => t.load),
    [8, 8],
  );
  record(f, M, "in-progress", "Spring2027", 5);
  const k = solveReference(f);
  assert.ok(!codes(k).includes(M) && term(k, N) === "1278");
  assert.equal(k.terms[0].load, 8);
  assert.ok(k.checks.length > 0);
  f.options.limit = 7;
  const blocked = solveReference(f);
  assert.ok(blocked.gaps.length > 0);
  assert.ok(blocked.terms.every((t) => t.load <= 7));
});
test("forecasts are opt-in, never invent current credit or fall back for a published term or another campus", () => {
  const f = fixture(
    { children: [M, N] },
    {
      terms: ["1268", "1272"],
      [M]: { terms: ["1268"], credits: 5 },
      [N]: { terms: ["1272"], campus: "MNS" },
      options: { count: 2 },
    },
  );
  assert.deepEqual(codes(solveReference(f)), []);
  f.options.forecast = true;
  const result = solveReference(f);
  assert.deepEqual(codes(result), [M]);
  assert.equal(result.picks[0].term, "1278");
  assert.equal(result.picks[0].credits, null);
  assert.equal(result.picks[0].observedTerm, "1268");
  assert.equal(result.terms[1].knownCredits, 0);
  assert.throws(() => applyReferenceSchedule(f, result, () => "id"));
  for (const fields of [
    { status: "variable", credits: null },
    { verifiedRules: false },
    { status: "ambiguous" },
    { status: "inactive" },
    { career: "Graduate" },
  ]) {
    assert.equal(solveReference(fixture(M, { [M]: fields })).picks.length, 0);
  }
});
test("changing the plan or edition invalidates the preview; applying a selected exact term cannot overwrite a placement", () => {
  const f = fixture(
    { children: [A, B] },
    { [B]: { rules: [clause(course(A))] } },
  );
  f.plan = projectReference(f.plan, f.tree);
  assert.deepEqual(genericRequirementTemplates(f.plan), []);
  const before = structuredClone(f);
  const s = solveReference(f);
  let id = 1;
  const next = applyReferenceSchedule(f, s, () => "auto-" + id++);
  assert.deepEqual(f, before);
  assert.equal(boardCourses(next).length, 2);
  const without = removeSnapshot(next, next.programs[0].documentId);
  assert.equal(boardCourses(without).length, 2);
  const edited = structuredClone(s);
  edited.picks[0].term = edited.picks[1].term;
  assert.throws(() => applyReferenceSchedule(f, edited, () => "unsafe"));
  assert.throws(() =>
    applyReferenceSchedule({ ...f, plan: next }, s, () => "unsafe"),
  );
  f.catalog.publication = "changed";
  assert.throws(() => applyReferenceSchedule(f, s, () => "unsafe"));
});
test("catalog projections keep exact alternatives and nested evidence, without importing raw fields", () => {
  const row = {
    code: A,
    term: "1272",
    course_id: "5",
    offering_number: "1",
    title: "Java",
    career: "Undergraduate",
    active: "A",
    lo: "3",
    hi: "3",
    fetched_at: new Date("2026-12-12"),
    verified: true,
    clauses: [
      {
        kind: "prerequisite",
        text: "one course",
        parse: "conditional_expression",
        expression: {
          op: "minimum_grade",
          grade: "C-",
          arg: {
            op: "any",
            args: [course(M), course("MATH 1161.XX")],
            unwanted: "no",
          },
        },
      },
    ],
  };
  const x = projectOfferings([row], "COL");
  assert.equal(x[0].rules[0].expression.arg.args[0].code, M);
  assert.equal(x[0].rules[0].expression.arg.args[1].op, "pattern");
  assert.doesNotMatch(JSON.stringify(x), /unwanted/);
  assert.ok(
    projectOfferings([row, row], "COL").every(
      (o) => o.credits === null && o.status === "ambiguous",
    ),
  );
  assert.equal(
    projectOfferings([{ ...row, verified: false }], "COL")[0].rules.length,
    0,
  );
  const membership = {
    no: 1,
    kind: "course",
    family: "membership",
    review: "observed",
  };
  const ref = {
    code: A,
    role: "leaf",
    excluded: false,
    link: "catalog_exact",
    rule: 1,
  };
  const base = {
    path: "0",
    parent: null,
    rules: [membership],
    courses: [ref],
    check: false,
  };
  const nodes = projectNodes(
    [
      base,
      {
        ...base,
        path: "1",
        parent: "0",
        courses: [ref, { ...ref, role: "exclusion", excluded: true }],
      },
      { ...base, path: "2", parent: "0", hidden: true },
      { ...base, path: "3", parent: "2" },
      { ...base, path: "4", parent: "0", check: true },
    ],
    false,
  );
  assert.deepEqual(
    nodes.map((n) => n.options),
    [[A], [], []],
  );
});

test("a survey is prioritized in the first feasible term, while co- and prerequisites still apply", () => {
  const intro = "BUSADM 1100";
  const f = fixture(
    { children: [A, B, C, { title: "University Survey", options: [intro] }] },
    { [intro]: { credits: 1 }, options: { limit: 6 } },
  );
  const s = solveReference(f);
  assert.equal(term(s, intro), "1272");
  const limited = fixture(
    { children: [A, B, C, { title: "University Survey", options: [intro] }] },
    {
      [intro]: { credits: 1, rules: [clause(course(A))] },
      options: { limit: 6 },
    },
  );
  const order = solveReference(limited);
  assert.equal(term(order, A), "1272");
  assert.equal(term(order, intro), "1278");
  const prior = fixture(
    { title: "University Survey", options: [intro] },
    {
      [intro]: {
        credits: 1,
        rules: [
          clause(null, "exclusion", {
            text: "Not open to students with credit for any OSU survey course.",
          }),
        ],
      },
    },
  );
  record(prior, "EXP 1100.02", "completed", null, 1, {
    title: "University Exploration Survey - Transfer",
  });
  assert.equal(solveReference(prior).picks.length, 0);
  assert.ok(solveReference(prior).gaps.length);
});

test("standing is checked before a term, never using that same term's credits or optional enrollment paths as proof", () => {
  const exam = (rank, credits = 0) =>
    fixture(
      { children: [A, B, C] },
      {
        [C]: {
          rules: [
            clause({ op: "standing" }, "prerequisite", {
              text: "Prereq: " + rank + " standing.",
            }),
          ],
        },
        options: { limit: 6, priorCredits: credits },
      },
    );
  for (const [name, n] of [
    ["Soph", 30],
    ["Jr", 60],
    ["Senior", 90],
  ]) {
    const f = exam(name, n - 6);
    const s = solveReference(f);
    assert.ok(term(s, C) > term(s, A) && term(s, C) > term(s, B));
    assert.equal(s.picks.find((p) => p.code === C).minimumPrior, n);
    const notYet = solveReference(exam(name, n - 7));
    assert.ok(!codes(notYet).includes(C));
    assert.ok(notYet.gaps.some((g) => g.kind === "standing" && g.title === C));
    const spoof = structuredClone(s);
    spoof.picks.find((p) => p.code === C).term = "1272";
    spoof.picks.find((p) => p.code === C).observedTerm = "1272";
    assert.throws(() =>
      applyReferenceSchedule(f, spoof, () => "id", { acknowledge: true }),
    );
  }
  const alt = fixture(C, {
    [C]: {
      rules: [
        clause(
          { op: "any", args: [{ op: "standing" }, { op: "permission" }] },
          "prerequisite",
          { text: "Prereq: Jr standing or permission of instructor." },
        ),
      ],
    },
  });
  const result = solveReference(alt);
  assert.ok(codes(result).includes(C));
  assert.ok(result.picks[0].review.length);
  const automatic = exam("Soph");
  delete automatic.options.priorCredits;
  record(automatic, M, "completed", "Autumn2026", 24);
  record(automatic, M, "completed", "Autumn2025", 24);
  record(automatic, N, "failed", "Autumn2025", 6);
  const planned = solveReference(automatic);
  assert.equal(planned.priorCredits, 24);
  assert.ok(term(planned, C) > term(planned, A));
  automatic.options.priorCredits = -1;
  assert.throws(() => solveReference(automatic));
});

test("decimal course families and two narrowly reviewed Fisher clauses do not become global aliases", () => {
  const t = "STAT 1430.02",
    q = "BUSOBA 2320",
    other = "CSE 2331";
  const variants = fixture(
    { children: [t, q, other] },
    {
      [q]: {
        rules: [
          clause(course("STAT 1430"), "prerequisite", {
            text: "Prereq: Stat 1430.",
          }),
        ],
      },
      [other]: {
        rules: [
          clause(course("STAT 1430"), "prerequisite", {
            text: "Prereq: Stat 1430.",
          }),
        ],
      },
    },
  );
  const first = solveReference(variants);
  assert.ok(term(first, q) > term(first, t));
  assert.ok(first.picks.find((p) => p.code === q).review.length);
  assert.equal(term(first, other), undefined);
  const micro = "ECON 2001.01",
    macro = "ECON 2002.01",
    logistics = "BUSML 3380";
  const f = fixture(
    { children: [micro, macro, logistics] },
    {
      [logistics]: {
        rules: [
          clause(
            {
              op: "all",
              args: [
                { op: "pattern", code: "ECON 2001.XX" },
                course("BUSML 2002.01"),
              ],
            },
            "prerequisite",
            { text: "Prereq: Econ 2001.01, or equiv.; and 2002.01, or equiv." },
          ),
        ],
      },
    },
  );
  const s = solveReference(f);
  assert.ok(
    term(s, logistics) > term(s, micro) && term(s, logistics) > term(s, macro),
  );
  f.catalog.offerings
    .filter((o) => o.code === logistics)
    .forEach((o) => {
      o.rules[0].text = "Prereq: revised rule.";
    });
  assert.equal(term(solveReference(f), logistics), undefined);
});
