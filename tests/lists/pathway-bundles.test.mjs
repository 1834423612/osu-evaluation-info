import test from "node:test";
import assert from "node:assert/strict";
import {
  readPathway,
  materialize,
  pathwaySource,
} from "../../scripts/planning/pathway-fixture.mjs";
import { prepareSubstitutions } from "../../scripts/planning/substitution-publication.mjs";
import { optionsForVariant } from "../../src/lib/lists/substitution-options.ts";
import {
  bindSelections,
  copyPathway,
  readSelections,
} from "../../src/lib/lists/course-selections.ts";
import { pathwayDocument } from "../../src/lib/lists/pathway-document.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { boardCourses } from "../../src/lib/planning/workspace.ts";
import { resolveBundle } from "../../src/lib/lists/pathway-bundles.ts";

const { payload, release } = prepareSubstitutions(pathwaySource);
const major = "INFOSYS-BS",
  slot = "ANTHROP 2200";
const plan = { ...readPathway(major), release };
const variant = plan.variants.find((v) => v.id === "standard");
const { results } = optionsForVariant(release, plan, payload.substitutions, {
  major,
  variant: variant.id,
  campus: "COL",
  entry: 2026,
});
const catalog = {
  release,
  courses: payload.substitutions.catalog,
  metrics: {},
};
const pair = ["ANIMSCI 2000", "ENR 3280"],
  over = ["EARTHSC 1108", "ANIMSCI 2000"];
const before = materialize(plan, variant.id);
const load = (terms) => terms.reduce((n, t) => n + t.load, 0);
function restore(codes, original = slot, source = catalog) {
  const params = new URLSearchParams();
  params.append("swap", original + "|" + codes.join(" + "));
  const swaps = new URLSearchParams(params.toString()).getAll("swap");
  const bound = bindSelections(plan, variant, results, source, swaps);
  const selected = readSelections(bound, variant.id, swaps);
  const terms = materialize(bound, variant.id, selected);
  return {
    bound,
    selected,
    terms,
    doc: pathwayDocument(bound, variant, terms, "Bundle"),
  };
}

test("a cumulative degree credit pool remains subject to review, including fractional excess", () => {
  const major = "FINANCE-BS",
    course = "BUSFIN 4265";
  const program = readPathway(major);
  const row = optionsForVariant(release, program, payload.substitutions, {
    major,
    variant: "standard",
    campus: "COL",
    entry: 2026,
  }).results[course];
  const choice = resolveBundle(
    catalog,
    row,
    ["ACCTMIS 3200", "BUSFIN 4224"],
    new Set(),
  ).choice;
  assert.equal(row.requiredCredits, 3);
  assert.equal(choice.credits, 4.5);
  assert.equal(choice.status, "planning");
  assert.match(choice.reason, /credit pool/);
  assert.ok(!choice.planningOnly);
  assert.equal(
    resolveBundle(catalog, row, ["ACCTMIS 3200", "ANIMSCI 2000"], new Set())
      .choice.planningOnly,
    true,
  );
});

test("a campus projection keeps real evidence, and Columbus ratings only attach to Columbus observations", () => {
  const row = optionsForVariant(release, plan, payload.substitutions, {
    major,
    variant: "standard",
    campus: "WST",
    entry: 2030,
  }).results[slot];
  const rating = { metrics: [], peer: { difficulty: 3, reports: 4 } };
  const { choice, catalog: resolved } = resolveBundle(
    {
      ...catalog,
      metrics: { [pair[0]]: rating, [pair[1]]: rating },
    },
    row,
    pair,
    new Set(),
  );
  assert.equal(choice.observed, false);
  assert.deepEqual(choice.referenceCampuses, ["WST", "COL"]);
  assert.deepEqual(choice.referenceTerms, ["1272", "1272"]);
  assert.equal(resolved[pair[0]].peer, undefined);
  assert.deepEqual(resolved[pair[1]].peer, rating.peer);
});

for (const [codes, credits] of [
  [pair, 4],
  [over, 5],
  [[...over, "ENR 3280"], 7],
]) {
  test(
    "restore, export and plan a custom " +
      credits +
      " credit bundle without awarding the GE",
    () => {
      const { doc, terms } = restore(codes);
      assert.equal(doc.selection[slot], codes.join(" + "));
      const { choice, requiredCredits, extraCredits } =
        doc.replacementEvidence[slot];
      assert.equal(requiredCredits, 4);
      assert.equal(extraCredits, credits - 4);
      assert.deepEqual(choice.codes, codes);
      assert.equal(choice.credits, credits);
      assert.equal(choice.status, "planning");
      assert.equal(choice.planningOnly, true);
      assert.match(choice.reason, /lab/i);
      const group = terms
        .flatMap((t) => t.items)
        .filter((i) => i.group === slot);
      assert.deepEqual(
        group.map((i) => i.code),
        codes,
      );
      assert.ok(
        group.every(
          (i) => i.planningOnly && i.classes && i.evidenceCampus === "COL",
        ),
      );
      assert.ok(
        !group[0].matches.planning.some((a) => a.join() === codes.join()),
      );
      assert.equal(load(terms), load(before) + credits - 4);
      let id = 0;
      const saved = copyPathway(
        emptyPlan(),
        terms,
        "Bundle",
        "COL",
        "bundle-scenario",
        () => "id-" + ++id,
      );
      const actual = boardCourses(saved.scenarios.at(-1).plan).map(
        (r) => r.course,
      );
      for (const code of codes) {
        const found = actual.filter((c) => c.subject + " " + c.number === code);
        assert.equal(found.length, 1);
        assert.equal(found[0].status, "planned");
        assert.equal(found[0].credits, null);
      }
      assert.ok(!actual.some((c) => c.subject + " " + c.number === slot));
      assert.ok(
        !results[slot].options.some((o) => o.codes.join() === codes.join()),
      );
      assert.equal(load(materialize(plan, variant.id)), load(before));
    },
  );
}

test("known pairs keep their published classification in either order", () => {
  for (const codes of [
    ["EARTHSC 1108", "EARTHSC 1200"],
    ["EARTHSC 1200", "EARTHSC 1108"],
  ]) {
    const { choice } = restore(codes).doc.replacementEvidence[slot];
    assert.equal(choice.status, "official");
    assert.deepEqual(choice.codes, codes);
    assert.ok(!choice.planningOnly);
  }
});

test("reject forged, stale, duplicate, equivalent, scheduled and under-credit choices", () => {
  for (const codes of [
    ["FAKE 1000", ...pair],
    ["__proto__", ...pair],
    [...pair, ...over],
    [pair[0], pair[0]],
    ["EARTHSC 1200", pair[0]],
    ["MATH 1151", pair[0]],
  ])
    assert.deepEqual(restore(codes).selected, {});
  assert.deepEqual(
    restore(pair, slot, { ...catalog, release: "old" }).selected,
    {},
  );
  assert.deepEqual(restore(pair, "BUSADM 1100").selected, {});
  const eq = Object.fromEntries(
    pair.map((c) => [
      c,
      catalog.courses[c].map((o) => ({ ...o, eq: "shared" })),
    ]),
  );
  assert.deepEqual(
    restore(pair, slot, { ...catalog, courses: eq }).selected,
    {},
  );
});
