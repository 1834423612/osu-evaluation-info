import test from "node:test";
import assert from "node:assert/strict";
import { resolveRules } from "../../src/lib/planning/rule-resolution.ts";
import { eligibility } from "../../src/lib/planning/study-eligibility.ts";
import { assessStudy } from "../../src/lib/planning/study-assessment.ts";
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
import { fixture, clause, record } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
  studyProblems,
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
test("A07 | contradictory placement records never certify the programming prerequisite", () => {
  const code = "CSE 2123";
  const placement = { op: "milestone", id: "java-equivalence" };
  const yes = mark(placement.id, "1268");
  const no = {
    ...mark(placement.id, "1268", "unmet"),
    sourceKind: "department",
  };
  for (const facts of [
    [yes, no],
    [no, yes],
  ]) {
    assert.equal(eligibility(placement, "1272", facts), "unknown");
    const f = fixture(
      { children: [code] },
      { terms: ["1272"], options: { start: "1272", count: 1 } },
    );
    f.options.ruleEvidence = [
      rule("entry", placement, { code, validFrom: "1268" }),
    ];
    f.options.milestones = facts;
    const p = solveReference(f);
    assert.equal(p.picks.length, 1);
    assert.ok(p.picks[0].review.includes("rule_unknown"));
    assert.equal(p.picks[0].conditional, true);
    assert.throws(
      () => applyReferenceSchedule(f, p, () => "id"),
      /no_exact_placements/,
    );
    f.options.milestones = [no];
    assert.equal(solveReference(f).picks.length, 0);
    assert.throws(
      () => applyReferenceSchedule(f, p, () => "id"),
      /stale_preview/,
    );
  }
  const grade = { ...course("CSE 1223"), minimum: "C" };
  const pass = { ...mark(grade.code, "1268"), grade: "B" };
  const fail = { ...mark(grade.code, "1268"), grade: "E" };
  assert.equal(eligibility(grade, "1282", [pass, fail]), "unknown");
  assert.equal(
    eligibility(grade, "1282", [fail, { ...pass, effectiveTerm: "1272" }]),
    "satisfied",
  );
});

test("A07 | failed eligibility is not a full semester, including nested alternatives", () => {
  const code = "CSE 2123";
  const milestone = (id) => ({ op: "milestone", id });
  const f = fixture(
    { children: [code] },
    { terms: ["1272"], options: { start: "1272", count: 1 } },
  );
  const a = milestone("placement");
  const b = milestone("credit");
  const c = milestone("department");
  f.options.milestones = [
    mark(a.id, "1268", "unmet"),
    mark(b.id, "1268", "unmet"),
  ];
  for (const condition of [a, any(a, all(b, c)), all(a, any(b, c))]) {
    f.options.ruleEvidence = [
      rule("entry", condition, { code, validFrom: "1268" }),
    ];
    const p = solveReference(f);
    assert.equal(p.picks.length, 0);
    assert.equal(p.gaps.find((g) => g.title === code)?.kind, "prior");
    const reasons = assessStudy(f, p).findings.map((finding) => finding.code);
    assert.ok(reasons.includes("prerequisite_unmet"));
    assert.ok(!reasons.includes("load_exceeded"));
  }
  f.options.ruleEvidence = [
    rule("entry", any(a, c), { code, validFrom: "1268" }),
  ];
  assert.equal(solveReference(f).picks[0].conditional, true);
  f.options.limit = 2;
  assert.equal(
    solveReference(f).gaps.find((g) => g.title === code)?.kind,
    "capacity",
  );
});
test("A07 | a verified alternative removes only its own prerequisite", () => {
  const placement = { op: "milestone", id: "java-equivalence" };
  const unknown = { op: "milestone", id: "other" };
  const prerequisite = course("CSE 1223");
  const code = "CSE 2123";
  const solve = (condition) => {
    const f = fixture(
      { children: [code] },
      { terms: ["1272"], options: { start: "1272", count: 1 } },
    );
    f.options.ruleEvidence = [
      rule("entry", condition, { code, validFrom: "1268" }),
    ];
    f.options.milestones = [mark(placement.id, "1268")];
    return [f, solveReference(f)];
  };
  for (const condition of [
    placement,
    any(placement, prerequisite),
    all(placement, any(prerequisite, placement)),
  ]) {
    const [f, p] = solve(condition);
    assert.equal(p.picks.length, 1);
    assert.ok(!p.picks[0].conditional);
    assert.equal(
      applyReferenceSchedule(f, p, () => "id").semesters[0].courses.length,
      1,
    );
  }
  assert.equal(solve(all(placement, prerequisite))[1].picks.length, 0);
  assert.equal(solve(all(placement, unknown))[1].picks[0].conditional, true);
  assert.equal(solve(all())[1].picks[0].conditional, true);
});

test("A07 | inline catalog grades need evidence even without a separate rule feed", () => {
  const target = "CSE 2123",
    java = "CSE 1223";
  const f = fixture(
    { children: [java, target] },
    {
      [target]: { rules: [clause({ op: "course", code: java, grade: "C" })] },
    },
  );
  record(f, java, "completed", "Autumn2026", 3);
  const p = solveReference(f);
  assert.equal(p.picks[0].code, target);
  assert.equal(p.picks[0].conditional, true);
  assert.throws(
    () => applyReferenceSchedule(f, p, () => "id"),
    /no_exact_placements/,
  );
  f.plan.semesters[0].courses[0].bdpGrade = "B";
  assert.ok(!solveReference(f).picks[0].conditional);
  f.plan.semesters[0].courses[0].bdpGrade = "D";
  assert.equal(solveReference(f).picks.length, 0);
});
test("A07 | a disputed registration condition follows the actual prerequisite chain", () => {
  const code = "CSE 2123",
    successor = "CSE 3241";
  const f = fixture(
    { children: [code, successor] },
    {
      [successor]: { rules: [clause(course(code))] },
    },
  );
  const id = "java-equivalence";
  f.options.ruleEvidence = [
    rule("java", { op: "milestone", id }, { code, validFrom: "1268" }),
  ];
  f.options.milestones = [mark(id, "1268"), mark(id, "1268", "unmet")];
  const disputed = solveReference(f);
  assert.equal(disputed.picks.length, 2);
  assert.ok(disputed.picks.every((p) => p.conditional));
  f.options.milestones = [mark(id, "1268")];
  assert.ok(solveReference(f).picks.every((p) => !p.conditional));
});

test("structured rules retain dated existing prerequisites through save and replay", () => {
  const java = "CSE 1223",
    target = "CSE 2123";
  for (const status of ["completed", "in-progress", "planned"]) {
    const f = fixture(
      { children: [java, target] },
      { terms: ["1272", "1278"], options: { start: "1272", count: 2 } },
    );
    record(
      f,
      java,
      status,
      status === "completed" ? "Autumn2026" : "Spring2027",
      3,
      status === "completed" ? { bdpGrade: "B" } : {},
    );
    f.options.campusPlan = {
      entry: "1268",
      graduation: "1278",
      admission: "admitted",
      education: "auto",
    };
    f.options.ruleEvidence = [
      rule(
        "entry",
        { ...course(java), minimum: "C" },
        { code: target, validFrom: "1268" },
      ),
    ];
    const fact = studyProblems(f).profile.ruleFacts.find((m) => m.id === java);
    assert.equal(fact.effectiveTerm, status === "completed" ? "1268" : "1272");
    assert.equal(
      fact.state,
      status === "completed" ? "confirmed" : "projected",
    );
    assert.equal(fact.verifiedAsOf, null);
    const p = solveReference(f);
    assert.equal(p.blockedByExisting, undefined, status);
    assert.notEqual(assessStudy(f, p).apply, "blocked", status);
    const next = p.picks.find((x) => x.code === target);
    assert.ok(next && !next.review.includes("rule_unmet"), status);
    assert.equal(next.term, status === "completed" ? "1272" : "1278");
    assert.equal(
      next.conditional,
      true,
      "local record alone is not official permission",
    );
    const copy = applyReferenceSchedule(f, p, () => crypto.randomUUID(), {
      acknowledge: true,
      drafts: true,
    });
    assert.equal(
      copy.semesters
        .flatMap((s) => s.courses)
        .filter((c) => c.number === "1223").length,
      1,
    );
    if (status === "completed") {
      f.options.milestones = [mark(java, "1268", "unmet")];
      assert.equal(
        solveReference(f).picks.length,
        0,
        "an explicit failed attempt cannot be waived by a local match",
      );
      delete f.options.milestones;
      f.plan.semesters[0].courses[0].bdpGrade = "D";
      assert.equal(solveReference(f).picks.length, 0);
      assert.throws(
        () =>
          applyReferenceSchedule(f, p, () => crypto.randomUUID(), {
            acknowledge: true,
            drafts: true,
          }),
        /stale/,
      );
    }
  }
});
test("undated transfer records remain unknown when a structured prerequisite needs a date", () => {
  const f = fixture({ children: ["CSE 1223", "CSE 2123"] });
  f.options.ruleEvidence = [
    rule("entry", course("CSE 1223"), { code: "CSE 2123", validFrom: "1268" }),
  ];
  record(f, "CSE 1223", "completed", null, 3);
  const fact = studyProblems(f).profile.ruleFacts.find(
    (m) => m.id === "CSE 1223",
  );
  assert.equal(fact.state, "unknown");
  assert.equal(fact.effectiveTerm, undefined);
  const p = solveReference(f);
  assert.ok(p.picks.some((c) => c.code === "CSE 2123" && c.conditional));
});
test("a minimum grade wrapper with missing evidence cannot authorize direct placement", () => {
  const java = "CSE 1223",
    target = "CSE 2123";
  const f = fixture(
    { children: [java, target] },
    {
      terms: ["1272"],
      options: { count: 1 },
      [target]: {
        rules: [clause({ op: "minimum_grade", arg: course(java), grade: "C" })],
      },
    },
  );
  record(f, java, "completed", "Autumn2026", 3);
  const p = solveReference(f);
  assert.equal(p.picks[0].conditional, true);
  assert.throws(
    () =>
      applyReferenceSchedule(f, p, () => crypto.randomUUID(), {
        acknowledge: true,
      }),
    /no_exact_placements/,
  );
  f.plan.semesters[0].courses[0].bdpGrade = "D";
  assert.equal(solveReference(f).picks.length, 0);
  f.plan.semesters[0].courses[0].bdpGrade = "B";
  assert.ok(!solveReference(f).picks[0].conditional);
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
