import { fixture } from "../planning/reference-fixtures.mjs";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixtureIndex, fixturePlan } from "./discovery-fixtures.mjs";
import {
  initialOptions,
  localEvidence,
  openRequirements,
  recommend,
} from "../../src/lib/catalog/recommendation-plan.ts";
import {
  expand,
  favoriteSignals,
  order,
  priors,
  toItem,
  weight,
} from "../../src/lib/catalog/recommendation-score.ts";
function pick(options = {}, plan = fixturePlan(), index = fixtureIndex()) {
  const prefs = { ...initialOptions, ...options };
  return recommend(
    index,
    "course",
    prefs,
    localEvidence(index, plan, prefs.program, prefs.rule),
  ).map((r) => r.candidate.course.catalogNumber);
}
test("versions, evidence roles, documents, completed parents and hidden programs cannot leak options", () => {
  const plan = fixturePlan(),
    mode = "requirements";
  assert.deepEqual(pick({ mode }), []);
  assert.deepEqual(pick({ mode, program: "program-0" }), ["1152"]);
  assert.deepEqual(pick({ mode, program: "program-1" }), ["2173"]);
  const parent = {
    ...plan.requirements[0],
    id: "parent",
    reportedStatus: "completed",
  };
  plan.requirements.push(parent);
  plan.requirements[0].parentId = "parent";
  assert.deepEqual(openRequirements(plan, "program-0"), []);
  plan.requirements[1].documentId = "doc-0";
  assert.deepEqual(openRequirements(plan, "program-1"), []);
  plan.hiddenPrograms = ["PRIVATE"];
  assert.deepEqual(openRequirements(plan, "program-0"), []);
});
test("local scheduling, unmet and conditional prerequisites, missing records and option-only courses", () => {
  const plan = fixturePlan(),
    index = fixtureIndex();
  const evidence = localEvidence(index, plan, "", "");
  assert.deepEqual(
    index.candidates.map((c) => evidence.get(c).status),
    [
      "eligible",
      "eligible",
      "conditional",
      "eligible",
      "eligible",
      "eligible",
      "eligible",
      "blocked",
      "unknown",
    ],
  );
  for (const n of ["1151", "2255", "1172", "3345"]) assert(!pick().includes(n));
  assert(pick({ hideTaken: false }).includes("1151"));
  assert(!pick({ hideTaken: false }).includes("3345"));
  assert(pick({}, null).includes("3345"));
  plan.semesters[0].courses[0].evidenceRole = "option";
  assert(!pick({}, plan).includes("1152"));
  assert(pick({}, plan).includes("1151"));
});
test("first-year, official threshold, no evidence, and free-text exploration stay distinct", () => {
  assert.deepEqual(pick({ score: "4.5" }), ["1152"]);
  assert.deepEqual(pick({ mode: "first", score: "none" }), ["1130"]);
  assert(pick({ score: "unrated" }).includes("1116"));
  assert(!pick({ score: "none" }).includes("1116"));
  assert.deepEqual(pick({ query: "math1152 Calculus" }), ["1152"]);
});
test("discovery corrects local typos while preserving course numbers, order and eligibility", () => {
  assert.deepEqual(pick({ query: "calclus" }), pick({ query: "calculus" }));
  assert.deepEqual(pick({ query: "MTAH1152" }), ["1152"]);
  assert.deepEqual(pick({ query: "1152 MTAH" }), ["1152"]);
  assert.deepEqual(pick({ query: "MTAH 1152H" }), []);
  assert.deepEqual(pick({ query: "MATH 1152.01" }), []);
  assert.deepEqual(pick({ query: "MATH 1151" }), []);
  assert.deepEqual(pick({ query: "MTAH 3345", hideTaken: false }), []);
  assert.deepEqual(pick({ query: "calclus", subject: "PSYCH" }), []);
  const index = fixtureIndex();
  index.candidates[1].course.title = "Practicum 2";
  assert.deepEqual(pick({ query: "Practicum 2" }, null, index), ["1152"]);
});
test("verified GE categories are matched exactly, without inventing course options", () => {
  const plan = fixturePlan(),
    index = fixtureIndex();
  Object.assign(plan.requirements[0], {
    alternatives: [],
    title: "Natural Science",
  });
  index.candidates[4].course.attributes = ["GEN Foundation: Natural Sciences"];
  index.candidates[5].course.attributes = ["Natural Science"];
  assert.deepEqual(
    pick({ mode: "requirements", program: "program-0" }, plan, index),
    ["1116"],
  );
});
test("comparable samples win over tiny extremes, priors remain separate and preferences change order", () => {
  const c = fixtureIndex().candidates[0],
    small = {
      ...c,
      rating: {
        ...c.rating,
        weightedResponseCount: 1,
        score: 5,
        confidence: "limited",
      },
    },
    large = { ...c, rating: { ...c.rating, score: 4.7 } },
    older = { ...c, rating: { ...c.rating, instrument: "SEI", score: 1 } };
  const prior = priors([small, large, c, older]);
  assert.equal(prior.SEI, 1);
  assert(prior.SSLE > 4);
  assert(weight(large, prior, "any") > weight(small, prior, "any"));
  assert(weight(c, prior, "lighter") > weight(c, prior, "challenge"));
});
test("other subjects precede repeated subjects, sections keep stable ids and teachers deduplicate", () => {
  const index = fixtureIndex();
  index.candidates[8].course.subject = "STAT";
  index.favorites = ["section:1272-MATH-1151-COL:10000"];
  const sections = order(expand(index, "section", () => 1));
  assert.equal(sections.length, 18);
  assert.equal(sections[3].candidate.course.subject, "STAT");
  assert.equal(toItem(index, sections[0], "section").focusSection, "10000");
  index.candidates[8].teachers = index.candidates[0].teachers;
  assert.equal(order(expand(index, "instructor", () => 1)).length, 8);
});

test("same-campus course popularity deduplicates across terms without joining sections, campuses or decimal variants", () => {
  const index = fixtureIndex();
  const offered = "course:1272-MATH-1152-COL";
  const valid = new Set([
    offered,
    "section:1272-MATH-1152-COL:10001",
    "instructor:example.1",
  ]);
  const other = [
    "course:1268-MATH-1152-MNS",
    "course:1268-MATH-1152.01-COL",
    "section:1268-MATH-1152-COL:10001",
    "course:1268-MATH-1116-COL",
  ];
  assert.deepEqual(favoriteSignals(other, index.term, valid), []);
  index.favorites = favoriteSignals(
    [
      ...other,
      "course:1268-MATH-1152-COL",
      offered,
      "instructor:osu:example.1",
    ],
    index.term,
    valid,
  );
  assert.deepEqual(index.favorites, [offered, "instructor:example.1"]);
  const rows = expand(index, "course", () => 1);
  const hit = rows.filter((r) => r.favorite);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].weight, 1.04);
  assert.equal(toItem(index, hit[0], "course").course.termCode, "1272");
});
test("source outages must not look like proven zero-sample courses", () => {
  const index = fixtureIndex();
  index.missing = ["RMP"];
  assert.deepEqual(pick({ score: "none" }, null, index), []);
  assert(pick({ score: "unrated" }, null, index).length);
  index.missing = ["SSLE / SEI"];
  assert.deepEqual(pick({ score: "unrated" }, null, index), []);
});

test("reference discovery needs a matching campus and a single academic career", () => {
  const { plan, tree } = fixture({ children: ["CSE 1223"] });
  const projected = projectReference(plan, tree);
  const program = projected.programs[0],
    ref = program.reference;
  const options = {
    ...initialOptions,
    mode: "requirements",
    program: program.id,
    rule: projected.requirements[1].id,
  };
  const index = fixtureIndex();
  const candidate = index.candidates[0];
  index.candidates = [candidate];
  Object.assign(candidate.course, {
    subject: "CSE",
    catalogNumber: "1223",
    description: "Basic",
  });
  function expect(campus, career, allowed) {
    index.campus = campus;
    candidate.course.academicCareer = career;
    const matches = localEvidence(index, projected, program.id, options.rule);
    const item = matches.get(candidate);
    const label = [ref.career, campus, career].join("/");
    assert.equal(Boolean(item.rule), allowed, label);
    assert.equal(item.status, allowed ? "eligible" : "unknown", label);
    assert.equal(item.starter, allowed && career === "Undergraduate", label);
    assert.equal(
      recommend(index, "course", options, matches).length,
      Number(allowed),
      label,
    );
    assert.equal(
      recommend(index, "course", { ...options, mode: "all" }, matches).length,
      1,
      label,
    );
  }
  expect("COL", "Undergraduate", true);
  expect("MNS", "Undergraduate", false);
  for (const career of [
    "Professional",
    "Graduate",
    "Undergraduate, Graduate",
    "Law",
    "",
    undefined,
  ])
    expect("COL", career, false);
  ref.campuses = undefined;
  expect("COL", "Undergraduate", false);
  ref.campuses = ["MNS", "COL"];
  expect("MNS", "Undergraduate", true);
  ref.career = undefined;
  expect("COL", "Undergraduate", false);
  ref.career = "GRAD";
  expect("COL", "Graduate", true);
  expect("COL", "Undergraduate", false);
  ref.career = "PROF";
  expect("COL", "Professional", true);
  Object.assign(ref, { programId: 1004 });
  program.code = "LAW-JD";
  expect("COL", "Law", true);
  expect("COL", "Professional", false);
});

test("unverified registration restrictions stay browsable but never earn first-year or eligibility boosts", () => {
  const index = fixtureIndex(),
    plan = fixturePlan();
  const selected = index.candidates[5];
  index.candidates = [selected];
  for (const description of [
    "Open only to students admitted to the major.",
    "Restricted to honors students.",
    "A minimum of 30 credit hours is required.",
    "Prereq: Math 1151 and at least 30 credits.",
    "Prereq: Math 9999 or above, or Math Placement Level L.",
  ]) {
    selected.course.description = description;
    for (const evidence of [plan, null]) {
      const m = localEvidence(index, evidence, "", "").get(selected);
      assert.equal(m.status, "unknown", description);
      assert.equal(m.starter, false, description);
      assert.deepEqual(pick({}, evidence, index), ["1130"]);
      assert.deepEqual(pick({ mode: "first" }, evidence, index), []);
    }
  }
  selected.course.description =
    "A 3-credit introduction to concurrency, placement of shapes and programming.";
  const match = localEvidence(index, plan, "", "").get(selected);
  assert.equal(match.status, "eligible");
  assert.equal(match.starter, true);
});
