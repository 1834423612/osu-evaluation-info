import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record, clause, course } from "./reference-fixtures.mjs";
import { fixture as nextFixture } from "./next-term-fixture.mjs";
import { fixturePlan, fixtureIndex } from "../user-data/discovery-fixtures.mjs";
import { planSchema } from "../../src/lib/planning/model.ts";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
import { localEvidence } from "../../src/lib/catalog/recommendation-plan.ts";
import { recommendCourses } from "../../src/lib/planning/recommendation.ts";
import { requirementProgress } from "../../src/lib/planning/snapshots.ts";
import { requirementCoverage } from "../../src/lib/planning/groups.ts";
const a = "CSE 1223",
  b = "CSE 2123";
const study = () =>
  fixture(
    { children: [a, b] },
    { [b]: { rules: [clause(course(a))] }, options: { count: 1, limit: 4 } },
  );
test("credit buckets and negative personal annotations never turn unearned rows into prerequisite or standing evidence", () => {
  for (const origin of ["transfer", "exam"])
    for (const [status, extra, earned] of [
      ["unknown", {}, false],
      ["planned", {}, false],
      ["in-progress", {}, false],
      ["completed", { evidenceRole: "unknown" }, false],
      ["unknown", { userStatus: "registered" }, false],
      ["completed", {}, true],
    ]) {
      const i = record(study(), a, status, null, 3, extra);
      i.plan.semesters[0].creditOrigin = origin;
      i.plan = planSchema.parse(i.plan);
      const result = solveReference(i);
      assert.equal(result.priorCredits, earned ? 3 : 0, origin + " " + status);
      assert.equal(
        result.picks.some((p) => p.code === b),
        earned,
      );
      assert.equal(
        result.matched.some((m) => m.code === a),
        earned,
      );
    }
  for (const userStatus of ["dropped-no-w", "withdrawn-w"]) {
    const i = record(study(), a, "planned", "Autumn2026", 3, { userStatus });
    assert.ok(!solveReference(i).picks.some((p) => p.code === b));
    assert.equal(i.plan.semesters[0].courses[0].status, "planned");
  }
});
test("an old plan is not prior completion, while an explicit earlier enrollment remains conditional", () => {
  const old = record(study(), a, "planned", "Autumn2026");
  assert.ok(!solveReference(old).picks.some((p) => p.code === b));
  const enrolled = record(study(), a, "in-progress", "Autumn2026");
  const result = solveReference(enrolled);
  assert.ok(result.picks.some((p) => p.code === b));
  assert.equal(result.priorCredits, 0);
  assert.ok(result.checks.length);
});
test("discovery respects raw observation roles and does not hide unearned transfer credits", () => {
  const p = fixturePlan(),
    idx = fixtureIndex();
  const s = p.semesters[0];
  s.term = null;
  s.creditOrigin = "transfer";
  s.courses[0].status = "unknown";
  const evidence = localEvidence(idx, p, "", "");
  assert.equal(evidence.get(idx.candidates[0]).taken, false);
  assert.notEqual(evidence.get(idx.candidates[1]).status, "eligible");
  s.courses[0].status = "completed";
  s.courses[0].evidenceRole = "unknown";
  assert.notEqual(
    localEvidence(idx, p, "", "").get(idx.candidates[1]).status,
    "eligible",
  );
});
test("failed and unverified allocations do not close a requirement or add earned or planned hours", () => {
  for (const [status, extra] of [
    ["failed", {}],
    ["unknown", {}],
    ["completed", { evidenceRole: "unknown" }],
    ["planned", { userStatus: "withdrawn-w" }],
  ]) {
    const p = fixturePlan(),
      r = p.requirements[0],
      c = p.semesters[0].courses[0];
    Object.assign(r, {
      kind: "credits",
      minimumCredits: 3,
      hierarchyReviewed: true,
    });
    delete r.reportedStatus;
    Object.assign(c, { status, ...extra });
    p.allocations = [{ courseId: c.id, requirementId: r.id, confirmed: true }];
    const result = requirementProgress(p, r.id);
    assert.equal(result.knownCredits, 0);
    assert.ok(!["satisfied", "planned"].includes(result.state));
    assert.equal(requirementCoverage(p, r.id).fulfilled, false);
  }
});

test("single-term preview checks the actual transfer status", () => {
  for (const status of ["unknown", "completed"]) {
    const f = nextFixture();
    f.catalog.offerings[0].rules = [clause(course("STAT 1000"))];
    record(f, "STAT 1000", status);
    f.plan.semesters[0].creditOrigin = "exam";
    const candidates = recommendCourses(f.plan, f.options).candidates;
    assert.equal(
      candidates.some((c) => c.key === "MATH 1151"),
      status === "completed",
    );
  }
});

test("an unmatched planned course never supplies historical units, standing or prerequisite evidence", () => {
  for (const patch of [
    null,
    { campus: "MNS" },
    { term: "1278" },
    { career: "Graduate" },
    { status: "inactive" },
    { min: 3, max: 5 },
    { status: "ambiguous" },
    { credits: NaN },
  ]) {
    const target = fixture(
      { children: [a, b] },
      { [b]: { rules: [clause(course(a))] }, options: { limit: 4, count: 2 } },
    );
    const first = target.catalog.offerings.find(
      (r) => r.code === a && r.term === "1272",
    );
    target.catalog.offerings = target.catalog.offerings.filter(
      (r) => r.code !== a,
    );
    if (patch) target.catalog.offerings.push({ ...first, ...patch });
    record(target, a, "planned", "Spring2027", 1);
    const result = solveReference(target);
    assert.equal(result.terms[0].blocked, true);
    assert.equal(result.terms[0].locked, 0);
    assert.ok(result.gaps.some((g) => g.kind === "unknown_load"));
    assert.equal(result.matched.length, 0);
    assert.equal(result.picks.length, 0);
    assert.equal(target.plan.semesters[0].courses[0].credits, 1);
  }
});

test("supplemental catalog rows can fill an existing load without becoming new major options", () => {
  const i = record(
    fixture(b, { options: { limit: 6, count: 1 } }),
    a,
    "planned",
    "Spring2027",
    1,
  );
  const source = i.catalog.offerings[0];
  assert.ok(solveReference(i).terms[0].blocked);
  i.catalog.offerings.push(
    { ...source, code: a },
    { ...source, code: "ART 1111" },
  );
  const profile = prepareStudy(i);
  assert.equal(profile.slots.has("ART 1111"), false);
  const solved = solveReference(i);
  assert.equal(solved.terms[0].locked, 3);
  assert.equal(solved.terms[0].load, 6);
  assert.deepEqual(
    solved.picks.map((p) => p.code),
    [b],
  );
  i.catalog.offerings.push({ ...source, code: a });
  assert.ok(solveReference(i).terms[0].blocked);
});
test("an explicitly completed course keeps transcript hours and chronology across duplicate sources", () => {
  const input = record(study(), a, "planned", "Autumn2026", 1);
  record(input, a, "completed", "Spring2027", 3);
  const result = solveReference(input);
  assert.equal(result.priorCredits, 0);
  assert.equal(result.terms[0].locked, 3);
  assert.equal(result.picks.length, 0);
});

const lockedPlan = (rule, terms, term = "Autumn2027") =>
  record(
    fixture(
      { children: [a, b] },
      { [a]: { terms }, [b]: { rules: [rule] }, options: { count: 2 } },
    ),
    b,
    "planned",
    term,
  );
test("locked courses require actual prerequisites before, concurrent or by the recorded term", () => {
  for (const [kind, term] of [
    ["prerequisite", "1272"],
    ["concurrent", "1278"],
    ["prerequisite_or_concurrent", "1278"],
  ]) {
    const input = lockedPlan(
      clause(course(a), kind),
      kind === "prerequisite_or_concurrent" ? ["1278"] : ["1272", "1278"],
    );
    const preview = solveReference(input);
    assert.deepEqual(
      preview.picks.map((p) => [p.code, p.term]),
      [[a, term]],
    );
    assert.equal(preview.priorCredits, 0);
    assert.equal(preview.terms[1].locked, 3);
    assert.throws(
      () => applyReferenceSchedule(input, preview, () => "new"),
      /confirm_conditions/,
    );
    const original = structuredClone(input.plan);
    const next = applyReferenceSchedule(input, preview, () => "new", {
      acknowledge: true,
    });
    assert.deepEqual(input.plan, original);
    assert.equal(next.semesters[0].courses[0].status, "planned");
    const wrong = {
      ...preview,
      picks: preview.picks.map((p) => ({
        ...p,
        term: "1272",
        observedTerm: "1272",
      })),
    };
    if (kind === "concurrent")
      assert.throws(
        () =>
          applyReferenceSchedule(input, wrong, () => "new", {
            acknowledge: true,
          }),
        /invalid_placement/,
      );
  }
});
test("an impossible lock blocks even unrelated additions and gives an independent diagnostic", () => {
  for (const [rule, terms, term, kind] of [
    [clause(course(a)), ["1278"], "Spring2027", "prior"],
    [clause(course(a), "concurrent"), ["1272"], "Autumn2027", "prior"],
    [
      clause({ op: "standing" }, "prerequisite", {
        text: "Prereq: Soph standing.",
      }),
      ["1272"],
      "Autumn2027",
      "standing",
    ],
  ]) {
    const input = lockedPlan(rule, terms, term);
    const preview = solveReference(input);
    assert.equal(preview.blockedByExisting, true);
    assert.ok(preview.gaps.some((g) => g.title === b && g.kind === kind));
    assert.deepEqual(preview.picks, []);
    const forged = {
      ...preview,
      blockedByExisting: false,
      picks: [
        {
          code: a,
          path: "0.000001",
          term: terms[0],
          observedTerm: terms[0],
          credits: 3,
        },
      ],
    };
    assert.throws(
      () =>
        applyReferenceSchedule(input, forged, () => "new", {
          acknowledge: true,
        }),
      /invalid_placement/,
    );
  }
  const input = record(
    lockedPlan(clause(null, "exclusion", { mentions: [a] }), ["1272"]),
    a,
    "planned",
    "Spring2027",
  );
  const result = solveReference(input);
  assert.equal(result.blockedByExisting, true);
  assert.ok(
    result.gaps.some(
      (g) => g.title === b && g.kind === "duplicate" && g.detail.includes(a),
    ),
  );
});
test("manual and grade checks on a lock stay visible and can be acknowledged", () => {
  for (const expr of [
    null,
    { op: "permission" },
    { op: "minimum_grade", arg: course(a) },
    { op: "any", args: [course("CSE 9999"), { op: "permission" }] },
  ]) {
    const input = lockedPlan(clause(expr), ["1272"]);
    const preview = solveReference(input);
    assert.ok(!preview.blockedByExisting);
    assert.ok(
      preview.checks.some(
        (c) =>
          c.title === b &&
          c.kind === "condition" &&
          c.detail === "prerequisite statement",
      ),
    );
    assert.throws(
      () => applyReferenceSchedule(input, preview, () => "new"),
      /confirm_conditions/,
    );
    applyReferenceSchedule(input, preview, () => "new", { acknowledge: true });
  }
});
test("a catalog refresh within a publication invalidates changed offerings, including supplemental courses", () => {
  const input = fixture({ children: [a] });
  input.catalog.offerings.push({ ...input.catalog.offerings[0], code: b });
  for (const change of [
    { title: "Revised" },
    { rules: [clause(course(a))] },
    { offering: "2" },
  ]) {
    const preview = solveReference(input);
    Object.assign(input.catalog.offerings.at(-1), change);
    assert.throws(
      () =>
        applyReferenceSchedule(input, preview, () => "new", {
          acknowledge: true,
        }),
      /stale_preview/,
    );
  }
});

test("a supplemental lock keeps its exact prerequisite in a wide choice group without becoming an option", () => {
  const options = [
    ...Array.from({ length: 24 }, (_, i) => "CSE " + (3000 + i)),
    a,
  ];
  const input = fixture({ children: [{ options }] });
  input.catalog.offerings.push({
    ...input.catalog.offerings[1],
    code: b,
    rules: [clause(course(a))],
  });
  record(input, b, "planned", "Autumn2027");
  const preview = solveReference(input);
  assert.ok(preview.limited);
  assert.ok(!preview.blockedByExisting);
  assert.deepEqual(
    preview.picks.map((p) => [p.code, p.term]),
    [[a, "1272"]],
  );
  assert.ok(!preview.matched.some((m) => m.code === b));
  const next = applyReferenceSchedule(input, preview, () => "new", {
    acknowledge: true,
  });
  assert.equal(next.semesters[0].courses[0].status, "planned");
  assert.equal(next.allocations.length, 1);
  input.catalog.offerings.at(-1).rules = [clause(course("CSE 9999"))];
  assert.equal(solveReference(input).blockedByExisting, true);
});
test("no feasible slot remains when a mandatory concurrent course exceeds capacity", () => {
  const input = lockedPlan(clause(course(a), "concurrent"), ["1278"]);
  input.options.limit = 5;
  assert.equal(solveReference(input).blockedByExisting, true);
  input.options.limit = 6;
  const preview = solveReference(input);
  assert.ok(!preview.blockedByExisting);
  assert.equal(preview.terms[1].load, 6);
});
test("confirmation preserves the printed conditions of unverified rows without hardening them into a rule", () => {
  const input = lockedPlan(clause(course("CSE 9999")), ["1272"]);
  for (const row of input.catalog.offerings)
    if (row.code === b) row.verifiedRules = false;
  const preview = solveReference(input);
  assert.ok(!preview.blockedByExisting);
  assert.ok(
    preview.checks.some(
      (c) =>
        c.title === b &&
        c.kind === "condition" &&
        c.detail === "prerequisite statement",
    ),
  );
  assert.throws(
    () => applyReferenceSchedule(input, preview, () => "new"),
    /confirm_conditions/,
  );
  applyReferenceSchedule(input, preview, () => "new", { acknowledge: true });
});
