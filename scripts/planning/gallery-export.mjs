import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { planningHorizon } from "../../src/lib/planning/degree-policy.ts";
import { designs } from "./gallery-design.mjs";

const { values } = parseArgs({
  options: { "snapshot-dir": { type: "string" }, output: { type: "string" } },
});
const dir = values["snapshot-dir"];
assert(dir && values.output, "--snapshot-dir DIR --output FILE");
const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const reference = json("tests/planning/study-examples.json");
const { edition, publication, publishedAt } = json(
  join(dir, "catalog-641-26941-COL.json"),
);
assert.equal(edition, reference.edition);
const regular = planningHorizon("1268", 8, false);
const cases = reference.cases.flatMap((base) =>
  designs(base).map((v) => {
    const origin = new Map(
      base.terms.flatMap((term, i) =>
        term.map((c, j) => [c, { term: regular[i], units: base.units[i][j] }]),
      ),
    );
    const path = base.code + "/" + v.id;
    for (const [code, target] of Object.entries(v.moves)) {
      assert(origin.has(code), path + " unknown " + code);
      origin.get(code).term = target;
    }
    for (const [code, target] of Object.entries(v.add ?? {})) {
      assert(!origin.has(code));
      const rows = json(
        join(dir, "workload-COL-" + target + "-UGRD.json"),
      ).offerings.filter((o) => o.code === code && o.status === "fixed");
      assert.equal(rows.length, 1);
      origin.set(code, { term: target, units: rows[0].credits });
    }
    const codes = [...new Set([...regular, ...Object.values(v.moves)])].sort();
    const grouped = codes.map((t) =>
      [...origin].filter(([, o]) => o.term === t),
    );
    const terms = grouped.map((g) => g.map(([c]) => c));
    const units = grouped.map((g) => g.map(([, o]) => o.units));
    const milestones = base.milestones.map(([c, due]) => [
      c,
      codes.indexOf(v.due?.[c] ?? regular[due - 1]) + 1,
    ]);
    return { ...base, terms, units, milestones, codes, path, design: v };
  }),
);
writeFileSync(
  values.output,
  JSON.stringify({ edition, publication, publishedAt, cases }) + "\n",
);
