import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  fixture,
  record,
  rule,
  clause,
  course,
} from "./reference-fixtures.mjs";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { planSchema, emptyPlan } from "../../src/lib/planning/model.ts";
import { createAlternativeGroup } from "../../src/lib/planning/groups.ts";
import * as recommendations from "../../src/lib/planning/recommendation.ts";
import { ratingPoints } from "../../src/lib/planning/recommendation-rating.ts";
import { explainTermChoice } from "../../src/lib/planning/recommendation-bundles.ts";
const { recommendCourses, applyRecommendationBundle, ratingRequest } =
  recommendations;
const A = "ART 1000",
  B = "BIOLOGY 1000",
  C = "CHEM 1000",
  targetTerm = "Spring2027";
const base = {
  currentTerm: "Autumn2026",
  targetTerm,
  maxCredits: 6,
  maxQuantitative: 2,
  quantitativeSubjects: [],
  sampleYear: 1,
};
const codes = (bundle) => bundle.map((c) => c.key).sort();
const run = (f) => recommendCourses(f.plan, f.options);
const electives = Array.from({ length: 60 }, (_, i) => "ART " + (1000 + i));
function personal(spec, credits = {}) {
  const plan = emptyPlan();
  plan.documents = [
    {
      id: "d",
      source: "standard-audit",
      pdfOrigin: "export",
      auditMode: "official",
      catalogTerm: null,
    },
  ];
  plan.programs = [
    {
      id: "p",
      documentId: "d",
      code: "TEST-BA",
      declaration: "declared",
      appliedVersion: "AU2026",
      catalogTerm: null,
      remainingCredits: null,
    },
  ];
  plan.requirements = spec.map((alternatives, i) => ({
    id: "r" + i,
    documentId: "d",
    programId: "p",
    parentId: null,
    kind: "courses",
    minimumCredits: null,
    minimumCourses: 1,
    page: 1,
    hierarchyReviewed: true,
    alternatives: alternatives.map((key) => {
      const [subject, number] = key.split(" ");
      return { subject, number, evidenceRole: "option" };
    }),
  }));
  const catalogCredits = Object.fromEntries(
    spec.flat().map((code) => [
      code,
      {
        min: credits[code] ?? 3,
        max: credits[code] ?? 3,
        description: "Introduction.",
      },
    ]),
  );
  return {
    plan: planSchema.parse(plan),
    options: {
      ...base,
      programId: "p",
      catalogCredits,
      manualCatalog: {
        campus: "COL",
        career: "UGRD",
        subjects: ["ART", "BIOLOGY", "CHEM"].map((code) => ({
          code,
          title: code,
        })),
      },
    },
  };
}
function published(spec, metadata = {}) {
  const { tree, catalog, plan } = fixture(spec, metadata);
  const projected = projectReference(plan, tree);
  return {
    plan: projected,
    options: {
      ...base,
      programId: projected.programs[0].id,
      source: { tree, catalog },
    },
  };
}
test("R01 a lower-ranked required course survives 60 same-rule alternatives", () => {
  const f = personal([electives, [B]]);
  f.options.preferredSubjects = ["ART"];
  const result = run(f);
  assert.equal(result.candidates.length, 61);
  assert.equal(result.candidates[60].key, B);
  assert.deepEqual(codes(result.bundle), [A, B]);
  assert.equal(result.allocation.length, 2);
  assert.equal(result.report.result, "feasible");
});
test("R02 a required corequisite beyond rank 60 travels with its dependent", () => {
  const f = published(
    { children: [...electives, B] },
    { [A]: { rules: [clause(course(B), "concurrent")] } },
  );
  f.options.preferredSubjects = ["ART"];
  f.options.ratings = { [A]: { score: 5, responses: 100, instrument: "SSLE" } };
  const result = run(f);
  assert.deepEqual(codes(result.bundle), [A, B]);
  assert.equal(result.candidates.find((c) => c.key === A).combinedOnly, true);
  f.options.maxCredits = 5;
  assert(!codes(run(f).bundle).includes(A));
});
test("R03 equal coverage states retain distinct alternative-group exclusions", () => {
  const f = personal([[A, B], [C]]);
  for (const code of [A, C])
    record(f, code, "planned", "Autumn2027", 3, { documentId: "d" });
  f.plan = createAlternativeGroup(
    f.plan,
    ["course-1", "course-2"],
    "Autumn2027",
    randomUUID,
  );
  f.options.preferredSubjects = ["ART", "BIOLOGY"];
  assert.deepEqual(codes(run(f).bundle), [B, C]);
});
test("R04 flexible options leave the only possible match to the constrained rule", () => {
  const f = personal([[A, B], [A]]);
  const result = run(f);
  assert.deepEqual(codes(result.bundle), [A, B]);
  assert.deepEqual(result.allocation.map((x) => [x.key, x.ruleId]).sort(), [
    [A, "r1"],
    [B, "r0"],
  ]);
  assert.equal(result.credits, 6);
  f.options.maxCredits = 3;
  const short = run(f);
  assert.equal(short.allocation.length, 1);
  assert.deepEqual(
    short.allocation.map((x) => [x.key, x.ruleId]),
    [[A, "r1"]],
  );
});
test("R05 only earned progress reduces the count or credit deficit", () => {
  for (const kind of ["courses", "credits"]) {
    const f = personal([[A, B, C]]);
    const rule = f.plan.requirements[0];
    Object.assign(rule, {
      kind,
      minimumCourses: kind === "courses" ? 2 : null,
      minimumCredits: kind === "credits" ? 6 : null,
    });
    record(f, A, "completed", "Autumn2026", 3, { documentId: "d" });
    f.plan.allocations.push({
      requirementId: "r0",
      courseId: "course-1",
      confirmed: true,
    });
    assert.deepEqual(codes(run(f).bundle), [B]);
    f.plan.allocations = [];
    f.plan.semesters = [];
    assert.deepEqual(codes(run(f).bundle), [A, B]);
    Object.assign(rule, {
      minimumCourses: kind === "courses" ? 1 : null,
      minimumCredits: kind === "credits" ? 3 : null,
    });
    assert.deepEqual(codes(run(f).bundle), [A]);
  }
});
test("R05 fixed credit precision, half-credit pairs and 24-item draft limit", () => {
  for (const [credit, limit, size] of [
    [1.5, 3, 2],
    [0.5, 1, 2],
    [1.500001, 3, 1],
    [1.5000001, 3, 0],
    [0, 3, 0],
  ]) {
    const f = personal([[A], [B]], { [A]: credit, [B]: credit });
    f.options.maxCredits = limit;
    assert.equal(run(f).bundle.length, size, String(credit));
  }
  const f = personal(
    electives.slice(0, 25).map((c) => [c]),
    Object.fromEntries(electives.map((c) => [c, 0.5])),
  );
  f.options.maxCredits = 15;
  const result = run(f);
  assert.equal(result.bundle.length, 24);
  assert(result.draftLimitReached);
});
test("R07 a C threshold requires a final letter even when credit is earned", () => {
  for (const [status, grade, expected] of [
    ["completed", "B", true],
    ["completed", "C", true],
    ["completed", "C-", false],
    ["completed", undefined, false],
    ["completed", "PA", false],
    ["completed", "K", false],
    ["completed", "EM", false],
    ["in-progress", undefined, false],
    ["failed", "E", false],
    ["withdrawn", "W", false],
  ]) {
    const f = personal([[B]]);
    f.options.catalogCredits[B].description =
      "Prereq: ART 1000 with a grade of C or better.";
    record(f, A, status, "Autumn2026", 3, { documentId: "d", bdpGrade: grade });
    const original = structuredClone(f.plan);
    assert.equal(codes(run(f).bundle).includes(B), expected, grade ?? status);
    assert.deepEqual(f.plan, original);
    if (grade === "C-") {
      f.plan.semesters[0].courses[0].personalResult = {
        term: "Autumn2026",
        campus: "COL",
        grade: "A",
        hours: 3,
      };
      assert.equal(run(f).bundle.length, 0);
    }
  }
});
test("R08 ratings rotate rule coverage, use separate priors and never change eligibility", () => {
  const f = personal([electives.slice(0, 24), [B]]);
  const before = run(f);
  const first = ratingRequest(before.candidates, "COL").courses;
  assert.equal(first.length, 24);
  assert(first.some((c) => c.id === B));
  const rest = ratingRequest(
    before.candidates,
    "COL",
    new Set(first.map((c) => c.id)),
  ).courses;
  assert.equal(rest.length, 1);
  assert(!first.some((c) => c.id === rest[0].id));
  f.options.ratings = {
    [A]: { instrument: "SSLE", score: 5, responses: 1 },
    [B]: { instrument: "SEI", score: 4.5, responses: 100 },
  };
  // Counterexample to the former unchecked course ranking. Retain its
  // arithmetic as a baseline, even though this pair cannot be compared.
  const previous = before.candidates
    .map((c) => {
      const rating = f.options.ratings[c.key];
      return {
        key: c.key,
        rating,
        legacy: c.score + (rating ? ratingPoints(rating) : 0.65 * 15),
      };
    })
    .sort((a, b) => b.legacy - a.legacy);
  assert.equal(previous[0].key, B);
  assert.equal(previous.find((c) => c.key === A).rating.responses, 1);
  assert.ok(
    ratingPoints(f.options.ratings[A]) < ratingPoints(f.options.ratings[B]),
  );
  const after = run(f);
  assert.deepEqual(codes(before.candidates), codes(after.candidates));
  assert.deepEqual(
    after.candidates.map((c) => c.key),
    before.candidates.map((c) => c.key),
  );
  assert.equal(after.candidates.find((c) => c.key === A).rating, undefined);
  assert.equal(
    after.candidates.find((c) => c.key === electives[1]).breakdown.rating,
    "missing",
  );
});
test("same requirement explanations distinguish an actual preference from stable ordering", () => {
  const f = personal([[A, B]]);
  f.options.maxCredits = 3;
  const before = run(f),
    tie = explainTermChoice(before.bundles[0], before.bundles);
  assert.equal(tie.current, A);
  assert.equal(tie.alternate, B);
  assert.deepEqual(tie.factors, []);
  f.options.preferredSubjects = ["BIOLOGY"];
  const after = run(f),
    why = explainTermChoice(after.bundles[0], after.bundles);
  assert.equal(why.current, B);
  assert.deepEqual(why.factors, [{ name: "subject", delta: 25 }]);
  assert.deepEqual(why.other, [A]);
  f.options.preferredSubjects = [];
  assert.deepEqual(
    run(f).bundle.map((c) => c.key),
    [A],
  );
});
test("R11 a preference cannot force an incompatible branch or displace an explicit allocation", () => {
  for (const [keep, prefer] of [
    [A, B],
    [B, A],
  ]) {
    const f = published({ children: [A, B], rules: [rule("anyxof", 1)] });
    f.options.preferredSubjects = [prefer.split(" ")[0]];
    assert.deepEqual(codes(run(f).bundle), [prefer]);
    assert.deepEqual(codes(run(f).candidates), [A, B]);
    record(f, keep, "completed", "Autumn2026");
    f.plan.allocations.push({
      requirementId: f.plan.requirements.find((r) =>
        r.alternatives.some((o) => o.subject === keep.split(" ")[0]),
      ).id,
      courseId: "course-1",
      confirmed: true,
    });
    assert.deepEqual(codes(run(f).bundle), []);
  }
});
test("R12 save rejects a different offering with identical units and code", () => {
  const f = published({ children: [A] });
  const result = run(f);
  assert.deepEqual(codes(result.bundle), [A]);
  const save = () =>
    applyRecommendationBundle(
      f.plan,
      result.bundle,
      targetTerm,
      randomUUID,
      f.options,
    );
  assert.doesNotThrow(save);
  const row = f.options.source.catalog.offerings[0];
  for (const key of ["offering", "courseId", "career", "campus", "code"]) {
    const saved = row[key];
    row[key] = key === "code" ? A + ".01" : "other";
    assert.throws(save, /invalid_placement|changed|mismatch/i, key);
    row[key] = saved;
  }
  f.options.source.catalog.publication = "new-release";
  assert.throws(save, /invalid_placement|changed|mismatch/i);
});

import { enumerateTerm, randomTerms } from "./oracle/term.mjs";
import { allocateTerm } from "../../src/lib/planning/recommendation-bundles.ts";

test("R04 only a permitted secondary match can reduce two deficits using one workload", () => {
  const items = [{ key: A, ruleIds: ["r0", "r1"], credits: 3 }];
  const demands = new Map(
    ["r0", "r1"].map((id) => [id, { count: 1, amount: 0, options: 1 }]),
  );
  const strict = allocateTerm(items, demands);
  assert.equal(strict.allocation.length, 1);
  const approved = allocateTerm(
    items,
    demands,
    new Map([["r0", new Set(["r1"])]]),
  );
  assert.equal(approved.allocation.length, 2);
  assert.equal(new Set(approved.allocation.map((a) => a.key)).size, 1);
});
test("term enumeration independently distinguishes zero, one and tied feasible assignments", () => {
  const data = {
    courses: [
      { key: A, hours: 6, heavy: 0 },
      { key: B, hours: 6, heavy: 0 },
    ],
    rules: [{ pool: [A, B], target: 2, credits: false }],
    capacity: 5,
    quantitative: 1,
  };
  assert.deepEqual(enumerateTerm(data), { gain: 0, scarce: 0, solutions: 0 });
  data.capacity = 6;
  assert.deepEqual(enumerateTerm(data), { gain: 1, scarce: 0, solutions: 2 });
  data.rules[0].pool = [B];
  assert.deepEqual(enumerateTerm(data), { gain: 1, scarce: 1, solutions: 1 });
});
test("1,000 count, credit, workload and overlap cases match independent enumeration", (t) => {
  let feasible = 0,
    returned = 0;
  for (const example of randomTerms(20261223, 1000)) {
    const { rules, courses, capacity, quantitative } = example;
    const f = personal(
      rules.map((r) => r.pool),
      Object.fromEntries(courses.map((c) => [c.key, c.hours / 2])),
    );
    f.options.maxCredits = capacity / 2;
    f.options.maxQuantitative = quantitative;
    f.options.quantitativeSubjects = ["MATH"];
    f.plan.requirements.forEach((r, i) =>
      Object.assign(
        r,
        rules[i].credits
          ? {
              kind: "credits",
              minimumCourses: null,
              minimumCredits: rules[i].target / 2,
            }
          : { minimumCourses: rules[i].target / 2 },
      ),
    );
    const oracle = enumerateTerm(example);
    const result = run(f);
    if (oracle.solutions) feasible++;
    if (result.bundle.length) returned++;
    const msg = JSON.stringify(example);
    assert.equal(!!result.bundle.length, !!oracle.solutions, msg);
    for (const bundle of result.bundles) {
      const selected = codes(bundle.items);
      assert.equal(new Set(selected).size, selected.length, msg);
      const rows = selected.map((k) => courses.find((c) => c.key === k));
      assert(rows.every(Boolean), msg);
      assert.equal(
        rows.reduce((n, c) => n + c.hours, 0),
        bundle.credits * 2,
        msg,
      );
      assert.equal(
        rows.reduce((n, c) => n + c.heavy, 0),
        bundle.quantitative,
        msg,
      );
      assert(
        bundle.credits * 2 <= capacity && bundle.quantitative <= quantitative,
        msg,
      );
      assert.equal(
        new Set(bundle.allocation.map((a) => a.key)).size,
        bundle.allocation.length,
        msg,
      );
      for (const match of bundle.allocation) {
        assert(selected.includes(match.key), msg);
        assert(
          rules[Number(match.ruleId.slice(1))].pool.includes(match.key),
          msg,
        );
      }
    }
    const gain = result.allocation.reduce((n, a) => n + a.marginalGain, 0);
    const rare = result.allocation.filter(
      (a) => rules[Number(a.ruleId.slice(1))].pool.length === 1,
    ).length;
    assert.deepEqual([gain, rare], [oracle.gain, oracle.scarce], msg);
  }
  t.diagnostic(
    JSON.stringify({
      seed: 20261223,
      cases: 1000,
      feasible,
      returned,
      zero: 1000 - feasible,
    }),
  );
});

test("R04 imported headings, observations and inferred catalog categories do not grant option membership", () => {
  const f = personal([[A], [B], [C]]);
  f.plan.requirements[0].alternatives = [];
  f.plan.requirements[0].title = A;
  f.plan.requirements[1].alternatives[0].evidenceRole = "observation";
  f.plan.requirements[2].alternatives = [];
  f.options.requirementCandidates = {
    r2: [{ subject: "CHEM", number: "1000" }],
  };
  assert.deepEqual(codes(run(f).bundle), []);
  assert.deepEqual(run(f).allocation, []);
});
test("R05 variable existing units stay unresolved and cannot become spare capacity", () => {
  const f = personal([[A], [B]]);
  record(f, A, "in-progress", "Spring2027", 3, { documentId: "d" });
  f.options.catalogCredits[A] = {
    min: 1,
    max: 4,
    description: "Introduction.",
  };
  const result = run(f);
  assert.equal(result.unresolvedExisting, 1);
  assert.equal(result.report.result, "unknown");
  assert(result.report.reasons.some((r) => r.code === "existing_units"));
  assert.deepEqual(codes(result.bundle), []);
});
test("R11 an unassigned prior observation cannot silently eliminate another permitted route", () => {
  const f = published({ children: [A, B], rules: [rule("anyxof", 1)] });
  record(f, A, "completed", "Autumn2026", 3);
  assert.deepEqual(codes(run(f).candidates), [B]);
});
test("R04 dense count-only alternatives are matched without consuming the mixed-credit assignment limit", () => {
  const keys = electives.slice(0, 9);
  const demands = new Map(
    keys.map((_, i) => ["rule" + i, { count: 1, amount: 0, options: 9 }]),
  );
  const items = keys.map((key) => ({
    key,
    credits: 3,
    ruleIds: [...demands.keys()],
  }));
  const result = allocateTerm(items, demands);
  assert.equal(result.allocation.length, 9);
  assert.equal(result.limited, false);
  assert.equal(new Set(result.allocation.map((a) => a.ruleId)).size, 9);
});
