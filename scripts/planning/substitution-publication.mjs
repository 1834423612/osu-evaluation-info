import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { substitutionSchema } from "../../src/lib/lists/substitution-schema.ts";
import { digestRelease, preparePathways } from "./pathway-release.mjs";

export function prepareSubstitutions(
  input,
  file = new URL(
    "../../data/planning/pathway-substitutions.jsonl",
    import.meta.url,
  ),
) {
  const { payload } = preparePathways(input);
  const [header, ...rows] = readFileSync(file, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  const data = substitutionSchema.parse({
    ...header,
    catalog: Object.fromEntries(rows),
  });
  assert.equal(rows.length, Object.keys(data.catalog).length);
  assert.equal(data.publication, payload.meta.publication);
  assert.equal(data.edition, payload.meta.edition);
  assert.equal(Object.keys(data.programs).length, payload.programs.length);
  const check = (code) => assert(data.catalog[code], code);
  for (const [code, observations] of Object.entries(data.catalog)) {
    assert.equal(
      new Set(observations.map((r) => r.campus + r.observed)).size,
      observations.length,
      code,
    );
  }
  const pool = new Set([...data.surveys, ...data.surveyPairs.flat()]);
  assert(pool.has("EXP 1100.02"));
  for (const { code, program } of payload.programs) {
    const p = data.programs[code];
    assert.equal(p.tree, program.treeId, code);
    for (const g of p.groups) g.codes.forEach(check);
    for (const v of program.variants) {
      const survey = v.degree.find((d) => d.key === "survey")?.codes;
      assert(
        survey?.length && survey.every((c) => pool.has(c)),
        code + " " + v.id,
      );
    }
  }
  for (const code of pool) check(code);
  for (const pair of [
    ...data.surveyPairs,
    ...Object.values(data.pairs).flat(),
  ]) {
    assert.notEqual(pair[0], pair[1]);
    pair.forEach(check);
  }
  for (const choices of Object.values(data.geCourses))
    Object.keys(choices).forEach(check);
  payload.substitutions = data;
  return { release: digestRelease(payload), payload };
}
