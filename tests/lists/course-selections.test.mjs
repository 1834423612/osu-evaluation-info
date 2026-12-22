import test from "node:test";
import assert from "node:assert/strict";
import {
  readPathway,
  materialize,
} from "../../scripts/planning/pathway-fixture.mjs";
import {
  bindSelections,
  readSelections,
  copyPathway,
} from "../../src/lib/lists/course-selections.ts";
import { pathwayDocument } from "../../src/lib/lists/pathway-document.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { boardCourses } from "../../src/lib/planning/workspace.ts";
import { studySchema } from "../../src/lib/lists/model.ts";
import { studyFrom, authorPathway } from "../../src/lib/lists/study.ts";
import { completeStudy } from "../../src/lib/lists/study-completion.ts";

const plan = { ...readPathway("INFOSYS-BS"), release: "r1" };
const variant = plan.variants.find((v) => v.id === "standard");
const math = "MATH 1151",
  survey = "BUSADM 1100",
  science = "ANTHROP 2200";

// Synthetic observations test the plumbing. The public evidence tests verify
// real course pairs separately and are the only authority for publication.
function slot(course, category, credits, groups) {
  const term = plan.base[course];
  const catalog = {};
  const options = groups.map((group) => {
    const codes = Object.keys(group);
    for (const [code, n] of Object.entries(group))
      catalog[code] = {
        metrics: [],
        seasons: {
          8: {
            title: code,
            credits: n,
            observed: "1268",
            tags: [],
            rules: [],
            classes: 1,
          },
        },
      };
    return {
      codes,
      credits: Object.values(group).reduce((x, y) => x + y, 0),
      status: category === "survey" ? "planning" : "official",
      referenceTerms: codes.map(() => "1268"),
      referenceCampuses: codes.map(() => "COL"),
      observed: term === "1268",
      minimumGrade: category === "requirement" ? "C" : undefined,
    };
  });
  return {
    release: plan.release,
    major: plan.code,
    variant: "standard",
    course,
    term,
    campus: "COL",
    category,
    requiredCredits: credits,
    allowAny: category === "survey",
    options,
    catalog,
    sources: [],
  };
}
const rows = {
  [math]: slot(math, "requirement", 5, [{ "MATH 1131": 5 }]),
  [survey]: slot(survey, "survey", 1, [{ "EXP 1100.02": 1 }]),
  [science]: slot(science, "ge", 4, [
    { "TEST 1101": 3, "TEST 1102": 1 },
    { "TEST 2201": 2, "TEST 2202": 1, "TEST 2203": 1 },
  ]),
};
const data = bindSelections(plan, variant, rows);
const read = (values) => readSelections(data, "standard", values);
const values = [
  math + "|MATH 1131",
  survey + "|EXP 1100.02",
  science + "|TEST 1101 + TEST 1102",
];
test("published single and multi-course choices survive export and scenario copy without awarding credit", () => {
  const choices = read(values);
  const terms = materialize(data, "standard", choices);
  const items = terms.flatMap((t) => t.items);
  assert.equal(items.filter((i) => i.group === science).length, 2);
  assert.equal(items.find((i) => i.secondary).code, "TEST 1102");
  assert.equal(items.find((i) => i.original === math).replacement, "official");
  assert.ok(items.find((i) => i.code === "EXP 1100.02").survey);
  const doc = pathwayDocument(data, variant, terms, "Test");
  assert.equal(doc.replacementEvidence[math].choice.minimumGrade, "C");
  assert.deepEqual(doc.selection, choices);
  assert.deepEqual(doc.replacementEvidence[science].choice.codes, [
    "TEST 1101",
    "TEST 1102",
  ]);
  assert.equal(
    doc.loadHours,
    materialize(plan, "standard").reduce((n, t) => n + t.load, 0),
  );
  let id = 0;
  const saved = copyPathway(
    emptyPlan(),
    terms,
    "Test",
    "COL",
    "test-id",
    () => "slot-" + ++id,
  ).scenarios.at(-1).plan;
  const group = saved.schedule.groups.find(
    (g) => g.title === "University Survey",
  );
  assert.equal(group.kind, "alternatives");
  assert.equal(group.selectedCourseId, group.courseIds[0]);
  const actual = boardCourses(saved).map((r) => r.course);
  assert.equal(actual.length, items.length);
  assert.equal(
    actual.find((c) => c.id === group.selectedCourseId).subject,
    "EXP",
  );
  assert.ok(actual.every((c) => c.status === "planned" && c.credits === null));
});
test("a three-part alternative stays atomic and can only come from this release", () => {
  const value = science + "|TEST 2201 + TEST 2202 + TEST 2203";
  const expanded = materialize(data, "standard", read([value]))
    .flatMap((t) => t.items)
    .filter((i) => i.group === science);
  assert.equal(expanded.length, 3);
  assert.deepEqual(
    expanded.map((i) => i.credits),
    [2, 1, 1],
  );
  assert.deepEqual(
    read([
      science + "|TEST 2201 + TEST 1101",
      math + "|EXP 1100.02",
      science + "|TEST 1102",
    ]),
    {},
  );
  assert.throws(
    () => materialize(data, "standard", { [science]: "TEST 1101" }),
    /Invalid alternative/,
  );
  for (const bad of [
    { release: "stale" },
    { major: "wrong" },
    { variant: "wrong" },
    { catalog: {} },
    { options: [{ ...rows[science].options[1], credits: 100 }] },
  ]) {
    const mismatched = bindSelections(plan, variant, {
      [science]: { ...rows[science], ...bad },
    });
    assert.deepEqual(readSelections(mismatched, "standard", [value]), {});
  }
});
test("duplicate course allocations are rejected and author plans do not inherit official approval", () => {
  const same = bindSelections(plan, variant, {
    ...rows,
    [science]: slot(science, "ge", 4, [
      { "MATH 1131": 5 },
      { "GENED 1201": 1 },
    ]),
  });
  assert.deepEqual(
    readSelections(same, "standard", [
      values[0],
      science + "|MATH 1131",
      science + "|GENED 1201",
    ]),
    { [math]: "MATH 1131" },
  );
  const unbound = bindSelections({ ...plan, authorPlan: true }, variant, rows);
  assert.deepEqual(unbound.substitutions.results, {});
  const linked = authorPlan(studyFrom(plan, "en"), plan);
  const author = bindSelections(linked, linked.variants[0], rows);
  assert.equal(
    author.substitutions.results[math].options[0].status,
    "planning",
  );
});

function authorPlan(study, program) {
  const { meta, catalog, transfers } = program;
  return authorPathway(
    program.title,
    studySchema.parse(JSON.parse(JSON.stringify(study))),
    { meta, catalog, transfers },
    program,
  );
}

test("a calibrated 41-course Psychology plan restores published choices and custom bundles after saving", async () => {
  const { prepareSubstitutions } =
    await import("../../scripts/planning/substitution-publication.mjs");
  const { pathwaySource } =
    await import("../../scripts/planning/pathway-fixture.mjs");
  const { optionsForVariant } =
    await import("../../src/lib/lists/substitution-options.ts");
  const { payload, release } = prepareSubstitutions(pathwaySource);
  const psych = { ...readPathway("PSYCH-BS"), release };
  const draft = studyFrom(psych, "en");
  const [version] = draft.versions;
  draft.versions = [version];
  delete version.basis;
  for (const c of version.courses)
    Object.assign(c, { areas: [], next: [], options: [], requirement: "" });
  const { study, matched } = completeStudy({
    study: draft,
    program: psych,
    versionIndex: 0,
    variantId: "standard",
    locale: "en",
    replace: true,
  });
  assert.equal(matched, 41);
  const { results } = optionsForVariant(release, psych, payload.substitutions, {
    major: psych.code,
    variant: "standard",
    campus: "COL",
    entry: 2026,
  });
  const catalog = {
    release,
    courses: payload.substitutions.catalog,
    metrics: {},
  };
  const original = "BIOLOGY 1101",
    key = "ANIMSCI 2000 + ENR 3280";
  const swaps = [original + "|" + key];
  function restore(saved, rows = results, source = catalog) {
    const author = authorPlan(saved, psych);
    return bindSelections(author, author.variants[0], rows, source, swaps);
  }
  const bound = restore(study);
  const builders = (slots) =>
    Object.keys(slots).filter((code) => slots[code].bundle);
  assert.ok(builders(results).includes(original));
  assert.deepEqual(builders(bound.substitutions.results), builders(results));
  const selected = readSelections(bound, "standard", swaps);
  assert.deepEqual(selected, { [original]: key });
  const items = materialize(bound, "standard", selected)
    .flatMap((t) => t.items)
    .filter((i) => i.original === original);
  assert.deepEqual(
    items.map((i) => i.code),
    key.split(" + "),
  );
  assert.equal(
    items.reduce((n, i) => n + i.credits, 0),
    4,
  );
  assert.ok(items.every((i) => i.planningOnly && i.replacement === "planning"));
  assert.deepEqual(
    readSelections(
      restore(study, results, { ...catalog, release: "stale" }),
      "standard",
      swaps,
    ),
    {},
  );

  for (const bad of [
    { major: "INFOSYS-BS" },
    { variant: "wrong" },
    { release: "other" },
    { term: "1298" },
    { campus: "WST" },
    { requiredCredits: 3 },
  ]) {
    const loaded = restore(study, {
      [original]: { ...results[original], ...bad },
    });
    assert.equal(loaded.substitutions.results[original], undefined);
  }
  for (const change of [
    (v) => {
      delete v.basis;
    },
    (v) => {
      v.basis.publication = "stale";
    },
    (v, c) => {
      c.period = "1298";
    },
    (v, c) => {
      c.hours = 3;
    },
    (v, c) => {
      c.areas = [];
    },
    (v, c) => {
      c.requirement = "Custom";
    },
    (v, c) => {
      c.next = ["PSYCH 3340"];
    },
    (v) => {
      v.courses.find((c) => c.code === "PSYCH 1100").next.push(original);
    },
  ]) {
    const altered = structuredClone(study),
      v = altered.versions[0];
    change(
      v,
      v.courses.find((c) => c.code === original),
    );
    assert.equal(restore(altered).substitutions.results[original], undefined);
  }
  const partial = structuredClone(study);
  partial.versions[0].courses.find((c) => c.code === original).hours = 3;
  assert.ok(restore(partial).substitutions.results["PSYCH 3340"].bundle);
});

test("a Survey replaces both CFAES halves in one operation, preserving the original plan when reset", async () => {
  const { prepareSubstitutions } =
    await import("../../scripts/planning/substitution-publication.mjs");
  const { pathwaySource } =
    await import("../../scripts/planning/pathway-fixture.mjs");
  const { optionsForVariant } =
    await import("../../src/lib/lists/substitution-options.ts");
  const { payload, release } = prepareSubstitutions(pathwaySource);
  const major = "ANIMSC-BS";
  const p = { ...readPathway(major), release };
  const v = p.variants[0];
  const { results } = optionsForVariant(release, p, payload.substitutions, {
    major,
    variant: v.id,
    campus: "COL",
    entry: 2026,
  });
  const bound = bindSelections(p, v, results);
  const list = (swaps) =>
    materialize(bound, v.id, readSelections(bound, v.id, swaps))
      .flatMap((t) => t.items)
      .filter((i) => i.survey);
  const before = list([]);
  assert.deepEqual(
    before.map((i) => i.credits),
    [0.5, 0.5],
  );
  const single = list(["FAES 1100|EXP 1100.02"]);
  assert.deepEqual(
    single.map((i) => i.code),
    ["EXP 1100.02"],
  );
  assert.equal(single[0].credits, 1);
  const pair = results["FAES 1100"].options.find(
    (o) => o.codes[0] === "FAES 1100" && o.codes.length === 2,
  );
  assert.ok(pair);
  const next = list(["FAES 1100|" + pair.codes.join(" + ")]);
  assert.deepEqual(
    next.map((i) => i.code),
    pair.codes,
  );
  assert.deepEqual(list([]), before);
});
