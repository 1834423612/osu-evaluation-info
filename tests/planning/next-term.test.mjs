import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./next-term-fixture.mjs";
import { recommendCourses } from "../../src/lib/planning/recommendation.ts";
const result = ({ plan, options }) => recommendCourses(plan, options);
const math = (f) => result(f).candidates.find((c) => c.key === "MATH 1151");
test("published sequence changes order only and matches explicit year and season across summer", () => {
  const f = fixture();
  assert.equal(math(f).sampleMatch, true);
  assert.deepEqual(
    result(f).bundle.map((c) => c.key),
    ["MATH 1151", "CSE 1223"],
  );
  assert.equal(math(f).credits, 3);
  assert.equal(result(f).credits, 6);
  f.options.sampleYear = 1;
  assert.equal(math(f).sampleMatch, false);
  delete f.options.example;
  assert.equal(math(f).sample, false);
});
test("strict tree and version identity rejects mismatches and inactive programs", () => {
  for (const mutate of [
    (f) => (f.tree.program.hold = true),
    (f) => (f.tree.version.id = 999),
    (f) => (f.tree.version.treeId += "x"),
    (f) => (f.tree.edition = "other"),
    (f) => (f.tree.program.campuses = ["WST"]),
    (f) => (f.catalog.campus = "COL"),
    (f) => (f.catalog.terms = ["1268"]),
    (f) => (f.catalog.status = "unavailable"),
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => result(f));
  }
  const f = fixture();
  delete f.options.source;
  assert.equal(result(f).candidates.length, 0);
});
test("ignore student observations, review pools, optional paths, auxiliary checks and exclusions", () => {
  for (const mutate of [
    (f) => (f.tree.nodes[1].excluded = ["MATH 1151"]),
    (f) => (f.tree.nodes[0].excluded = ["MATH 1151"]),
    (f) => (f.tree.nodes[1].check = true),
    (f) => (f.tree.nodes[0].review = true),
    (f) => (f.tree.nodes[1].unresolved = ["MATH 9999"]),
    (f) => (f.tree.nodes[1].rules[0].manual = true),
    (f) => (f.tree.nodes[1].rules[0].variable = true),
    (f) =>
      f.tree.nodes[0].rules.push({ kind: "anyxof", comparison: "if_needed" }),
    (f) =>
      (f.plan.requirements[1].alternatives[0].evidenceRole = "observation"),
    (f) => (f.plan.requirements[1].alternatives[0].evidenceRole = undefined),
  ]) {
    const f = fixture();
    mutate(f);
    f.options.requirementCandidates = {
      [f.plan.requirements[1].id]: [{ subject: "MATH", number: "1151" }],
    };
    assert.equal(math(f), undefined);
  }
});
test("require campus, term, career, unique fixed credits and verified rules, even with stale fallback data", () => {
  for (const patch of [
    { term: "1268" },
    { campus: "COL" },
    { career: "Graduate" },
    { status: "variable" },
    { status: "inactive" },
    { status: "ambiguous" },
    { verifiedRules: false },
    { max: 5 },
    { credits: null },
    {
      rules: [
        {
          kind: "prerequisite",
          expression: { op: "course", code: "STAT 1000" },
        },
      ],
    },
    { rules: [{ kind: "prerequisite", expression: { op: "permission" } }] },
  ]) {
    const f = fixture();
    Object.assign(f.catalog.offerings[0], patch);
    f.options.catalogCredits = { "MATH 1151": { min: 12, max: 12 } };
    f.options.eligibility = { "MATH 1151": "eligible" };
    assert.equal(math(f), undefined);
  }
  const f = fixture();
  f.catalog.offerings.push({ ...f.catalog.offerings[0] });
  assert.equal(math(f), undefined);
});
test("conflicting schedule or uncertain course identities cannot act as sequencing hints", () => {
  for (const patch of [
    { candidate: false },
    { programIds: [999] },
    { verifiedVersion: 50 },
    { publication: "historical_example" },
    { usage: ["proposal_review"] },
    { review: "semester_label_review" },
  ]) {
    const f = fixture();
    Object.assign(f.sample, patch);
    assert.equal(math(f).sample, false);
  }
  for (const patch of [
    { status: "unresolved_abbreviation" },
    { relation: "contextual_mention" },
    { printed: "MATH 1152" },
    { status: "confirmed", versionId: 75, route: "licensure" },
  ]) {
    const f = fixture();
    f.sample.verifiedVersion = 75;
    Object.assign(f.example.periods[1].items[0].courses[0], patch);
    assert.equal(math(f).sample, false);
  }
});
test("mutually exclusive courses cannot enter one draft, unknown existing load blocks the pack", () => {
  const f = fixture();
  f.catalog.offerings[0].rules = [
    { kind: "exclusion", mentions: ["CSE 1223"], parse: "structured" },
  ];
  assert.equal(result(f).bundle.length, 1);
  f.plan.semesters = [
    {
      term: "Spring2027",
      reportedCredits: null,
      courses: [
        {
          kind: "course",
          subject: "ART",
          number: "1111",
          status: "planned",
          credits: 1,
          evidenceRole: "observation",
        },
      ],
    },
  ];
  assert.equal(result(f).unresolvedExisting, 1);
  assert.equal(result(f).bundle.length, 0);
});

test("a one-course choice keeps both alternatives visible without packing both", () => {
  const f = fixture();
  f.tree.nodes[1].options.push("CSE 1223");
  f.plan.requirements[1].alternatives.push(
    ...f.plan.requirements[2].alternatives,
  );
  f.tree.nodes[2].check = true;
  assert.equal(result(f).candidates.length, 2);
  assert.equal(result(f).bundle.length, 1);
});
test("prior completion and current enrollment are distinct prerequisite evidence", () => {
  for (const [status, expected] of [
    ["completed", "eligible"],
    ["in-progress", "conditional"],
    ["failed", undefined],
    ["planned", undefined],
  ]) {
    const f = fixture();
    f.catalog.offerings[0].rules = [
      { kind: "prerequisite", expression: { op: "course", code: "STAT 1000" } },
    ];
    f.plan.semesters = [
      {
        term: "Autumn2026",
        courses: [
          {
            kind: "course",
            subject: "STAT",
            number: "1000",
            status,
            credits: 3,
            evidenceRole: "observation",
          },
        ],
      },
    ];
    assert.equal(math(f)?.eligibility, expected, status);
  }
});
