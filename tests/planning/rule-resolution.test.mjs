import test from "node:test";
import assert from "node:assert/strict";
import { resolveRules } from "../../src/lib/planning/rule-resolution.ts";
import { eligibility } from "../../src/lib/planning/study-eligibility.ts";
const s = {
  code: "ACCTMIS 4660",
  term: "1282",
  campus: "COL",
  career: "UGRD",
  question: "registration",
  version: "AU22",
};
const rule = (sourceId, condition, extra = {}) => ({
  sourceId,
  sourceKind: "registrar",
  code: s.code,
  campuses: ["COL"],
  career: "UGRD",
  validFrom: "1278",
  validThrough: "1292",
  published: "2026-09-01",
  collected: "2026-10-01",
  locator: "p.12",
  version: "AU22",
  parseStatus: "structured",
  condition,
  ...extra,
});
const course = (code, order = "before") => ({ op: "course", code, order });
const any = (...args) => ({ op: "any", args });
const all = (...args) => ({ op: "all", args });
const mark = (id, effectiveTerm, state = "confirmed") => ({
  id,
  state,
  effectiveTerm,
  sourceKind: "registrar",
  verifiedAsOf: "2026-10-01",
});
const a = rule("A", any(course("ACCTMIS 3620"), course("CSE 3241"))),
  b = rule("B", any(course("ACCTMIS 3610"), course("CSE 3241")));
test("4660 competing sources do not invent an intersection, concurrent 3241 cannot stand in for before", () => {
  const m = [mark("ACCTMIS 3620", "1278"), mark("CSE 3241", "1282")];
  const x = resolveRules(s, [a, b], m);
  assert.equal(x.reason, "rule_conflict");
  assert.deepEqual(x.sources, ["A", "B"]);
  assert.equal(x.state, "unknown");
  assert.equal(
    resolveRules(s, [a, b], [...m, mark("CSE 3241", "1278")]).state,
    "satisfied",
  );
  for (const other of [
    { validThrough: "1278", supersedes: ["A"] },
    { campuses: ["MNS"] },
    { career: "GRAD" },
    { sourceKind: "sample" },
    { sourceKind: "self" },
    { code: "OTHER" },
  ])
    assert.equal(
      resolveRules(s, [a, { ...b, ...other }], m).state,
      "satisfied",
    );
  assert.equal(
    resolveRules(s, [a, { ...b, supersedes: ["A"] }], m).state,
    "unsatisfied",
  );
});
test("legacy degree version independent of registration window and literal mentions", () => {
  const old = {
      ...a,
      sourceKind: "audit",
      validFrom: "1228",
      validThrough: "1268",
    },
    next = { ...b, sourceKind: "audit", version: "AU27" };
  for (const term of ["1268", "1278", "1288"])
    assert.deepEqual(
      resolveRules(
        { ...s, term, question: "degree", entry: "1268" },
        [old, next, b],
        [],
      ).sources,
      ["A"],
    );
  assert.equal(
    resolveRules(
      s,
      [{ ...a, parseStatus: "literal", mentions: ["ACCTMIS 3620"] }],
      [],
    ).state,
    "unknown",
  );
  assert.equal(
    resolveRules(
      { ...s, question: "degree", version: "missing" },
      [old, next],
      [],
    ).state,
    "unknown",
  );
});
test("2366 program and specialization have independent dates, unknown math grade stays unknown", () => {
  const c = all(
    { op: "milestone", id: "admission" },
    { op: "milestone", id: "specialization" },
    { ...course("MATH 1151"), minimum: "C" },
  );
  const m = [
    mark("admission", "1272"),
    { ...mark("MATH 1151", "1278"), grade: "B" },
  ];
  for (const [t, v, result] of [
    ["1282", "pending", "conditional"],
    ["1288", "confirmed", "unsatisfied"],
    ["1282", "confirmed", "satisfied"],
    ["1282", "unmet", "unsatisfied"],
  ])
    assert.equal(
      eligibility(c, "1282", [...m, mark("specialization", t, v)]),
      result,
    );
  assert.equal(
    eligibility(c, "1282", [
      m[0],
      mark("specialization", "1278"),
      mark("MATH 1151", "1278"),
    ]),
    "unknown",
  );
});
test("1223 placement and 2123 propagate unknown equivalence, grade failure and exact concurrency", () => {
  const z = any({ op: "milestone", id: "placement" }, course("CSE 1223"));
  assert.equal(eligibility(z, "1282", []), "unknown");
  for (const [state, result] of [
    ["confirmed", "satisfied"],
    ["projected", "conditional"],
    ["unknown", "unknown"],
  ])
    assert.equal(
      eligibility(z, "1282", [mark("CSE 1223", "1278", state)]),
      result,
    );
  assert.equal(
    eligibility(z, "1282", [mark("placement", "1278")]),
    "satisfied",
  );
  assert.equal(
    eligibility(all(course("CSE 1223"), z), "1282", [
      mark("CSE 1223", "1278", "unmet"),
    ]),
    "unsatisfied",
  );
  for (const [order, result] of [
    ["before", "unsatisfied"],
    ["by", "satisfied"],
    ["together", "satisfied"],
  ])
    assert.equal(
      eligibility(course("CSE 1223", order), "1282", [
        mark("CSE 1223", "1282"),
      ]),
      result,
    );
});
import { fixture } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
test("scope and dates constrain actual placements, stale replays cannot waive specialization", () => {
  const code = "MATH 2366";
  const f = fixture(code);
  f.options.specialization = "1282";
  for (const o of f.catalog.offerings)
    o.rules.push({
      kind: "restriction",
      parse: "text_only",
      expression: null,
      text: "Open only to majors in MIS (Management Information Systems).",
      mentions: [],
    });
  const p = solveReference(f);
  assert.ok(p.picks.length);
  assert.ok(p.picks[0].term >= "1282");
  f.options.specialization = "pending";
  assert.throws(() => applyReferenceSchedule(f, p, () => "id"), /stale/);
  assert.equal(solveReference(f).picks.length, 0);
});
test("typed rules participate in optimizer and source changes invalidate evidence", () => {
  const f = fixture({ children: [s.code, "ACCTMIS 3620"] });
  f.options.ruleEvidence = [{ ...a, validFrom: "1268" }];
  const p = solveReference(f);
  const t = (c) => p.picks.find((x) => x.code === c).term;
  assert.ok(t("ACCTMIS 3620") < t(s.code));
  f.options.ruleEvidence.push({ ...b, validFrom: "1268" });
  assert.throws(() => applyReferenceSchedule(f, p, () => "id"), /stale/);
  const q = solveReference(f);
  assert.ok(
    q.picks.find((x) => x.code === s.code).review.includes("rule_conflict"),
  );
});
test("a renumbered course, replacement ID or different offering cannot supply a rule by title or reused number", () => {
  const facts = [mark("ACCTMIS 3620", "1278")];
  const scope = { ...s, courseId: "111", offering: "1" };
  const current = { ...a, courseId: "111", offering: "1" };
  assert.equal(resolveRules(scope, [current], facts).state, "satisfied");
  for (const change of [
    { courseId: "222" },
    { offering: "2" },
    { code: "ACCTMIS 4661" },
  ]) {
    const different = { ...current, ...change };
    assert.equal(resolveRules(scope, [different], facts).state, "unknown");
    assert.deepEqual(
      resolveRules(
        scope,
        [current, { ...different, sourceId: "new", supersedes: ["A"] }],
        facts,
      ).sources,
      ["A"],
    );
  }
  assert.equal(resolveRules(s, [current], facts).state, "unknown");
  const f = fixture(s.code, {
    terms: ["1282"],
    options: { start: "1282", count: 1, ruleEvidence: [current] },
  });
  f.catalog.offerings[0].courseId = "222";
  const result = solveReference(f);
  assert.equal(result.picks.length, 1);
  assert.ok(result.picks[0].review.includes("rule_unknown"));
  const changed = structuredClone(f);
  changed.catalog.offerings[0].courseId = "111";
  assert.throws(
    () => applyReferenceSchedule(changed, result, () => "id"),
    /stale/,
  );
});
