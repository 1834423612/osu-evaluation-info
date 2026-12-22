import test from "node:test";
import assert from "node:assert/strict";
import { pathwaySource } from "../../scripts/planning/pathway-fixture.mjs";
import { prepareSubstitutions } from "../../scripts/planning/substitution-publication.mjs";
import { optionsForVariant } from "../../src/lib/lists/substitution-options.ts";

const { release, payload } = prepareSubstitutions(pathwaySource);
const batch = (major = "INFOSYS-BS", variant = "standard", extra = {}) =>
  optionsForVariant(
    release,
    pathwaySource.programs[major],
    payload.substitutions,
    { major, variant, campus: "COL", entry: 2026, ...extra },
  );
test("Fisher calculus has a scoped grade, five hours and actual observations", () => {
  const find = (opt) => opt.codes.join() === "MATH 1131";
  const fall = batch().results["MATH 1151"];
  const calc = fall.options.find(find);
  assert.equal(calc.status, "official");
  assert.equal(calc.minimumGrade, "C");
  assert.equal(calc.credits, 5);
  assert.deepEqual(calc.referenceTerms, ["1268"]);
  assert.equal(calc.observed, true);
  const summer = batch(undefined, undefined, {
    course: "MATH 1151",
    term: "1264",
  }).results["MATH 1151"].options.find(find);
  assert(!summer.observed);
  assert(!summer.referenceTerms.includes("1264"));
  assert(!batch("CSENG-BS").results["MATH 1151"].options.some(find));
});
test("All published versions expose cross-college surveys and keep combinations scoped", () => {
  let count = 0,
    triples = 0,
    max = 0;
  for (const p of Object.values(pathwaySource.programs))
    for (const v of p.variants) {
      const data = batch(p.code, v.id);
      count++;
      const survey = v.degree.find((d) => d.key === "survey").codes;
      for (const code of survey) {
        const row = data.results[code];
        assert(row.allowAny, p.code + " " + code);
        assert(
          row.options.some(
            (o) => o.codes.includes("EXP 1100.02") && o.status === "planning",
          ),
        );
        assert(!row.options.some((o) => o.codes.includes("BUSADM 1200")));
      }
      for (const row of Object.values(data.results)) {
        if (
          row.category !== "survey" &&
          row.requiredCredits >= 2 &&
          row.options.length
        )
          assert.ok(
            row.bundle,
            p.code + " " + row.course + " lacks custom bundles",
          );
        if (row.category === "survey") assert.equal(row.bundle, undefined);
        for (const option of row.options) {
          if (option.codes.includes(row.course)) {
            assert.equal(p.code, "ANIMSC-BS");
            assert.equal(row.category, "survey");
            assert.equal(option.codes.length, 2);
            assert.equal(option.credits, 1);
          }
          assert.equal(option.codes.length, new Set(option.codes).size);
          assert.equal(
            option.credits,
            option.codes.reduce(
              (sum, k, i) =>
                sum +
                row.catalog[k].seasons[option.referenceTerms[i].at(-1)].credits,
              0,
            ),
          );
          if (option.codes.length === 3) {
            assert.equal(row.category, "requirement");
            assert.equal(option.status, "planning");
            triples++;
          }
        }
      }
      max = Math.max(max, Buffer.byteLength(JSON.stringify(data)));
    }
  assert.equal(count, 189);
  assert(triples > 0);
  assert(max < 4000000);
});
test("The natural science lab must be the designated partner", () => {
  const options = batch().results["ANTHROP 2200"].options;
  assert(
    options.some(
      (o) => o.codes.join() === "EARTHSC 1108,EARTHSC 1200" && o.credits === 4,
    ),
  );
  assert(!options.some((o) => o.codes.join() === "EARTHSC 1108,ENR 2101"));
  const chemistry = batch("CSENG-BS").results["CHEM 1250"];
  assert(chemistry.options.every((o) => o.codes.length <= 2));
});
test("A paired survey replaces the whole hour and can retain the college component", () => {
  const rows = batch("ANIMSC-BS").results;
  for (const code of ["FAES 1100", "ANIMSCI 1100"]) {
    const row = rows[code];
    assert.equal(row.requiredCredits, 1);
    assert(row.options.every((o) => o.credits === 1));
    assert(
      row.options.some((o) => o.codes.join() === "FAES 1100,AEDECON 1100"),
    );
    assert(
      !row.options.some((o) => o.codes.join() === "FAES 1100,ANIMSCI 1100"),
    );
  }
});
test("A campus change or entry projection does not invent future classes", () => {
  const row = batch("INFOSYS-BS", "standard", { campus: "WST", entry: 2032 })
    .results["MATH 1151"];
  assert.equal(row.term, "1328");
  assert.deepEqual(row.options[0].referenceCampuses, ["COL"]);
  assert.deepEqual(row.options[0].referenceTerms, ["1268"]);
  assert.equal(row.options[0].observed, false);
});
