import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveDiscoveryCampus } from "../../src/lib/catalog/recommendation-offerings.ts";
import {
  localEvidence,
  initialOptions,
  recommend,
} from "../../src/lib/catalog/recommendation-plan.ts";
import { fixtureIndex } from "../user-data/discovery-fixtures.mjs";
import { fixture } from "./reference-fixtures.mjs";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";

const campuses = ["LMA", "MNS", "MRN", "NWK", "WST", "COL"].map((code) => ({
  code,
}));

test("Discovery prefers COL regardless of row count and respects an unavailable explicit location", () => {
  assert.equal(resolveDiscoveryCampus(campuses, ""), "COL");
  assert.equal(resolveDiscoveryCampus(campuses.slice(0, -1), ""), "LMA");
  assert.equal(resolveDiscoveryCampus(campuses.slice(0, -1), "COL"), undefined);
  assert.equal(resolveDiscoveryCampus([], ""), undefined);
});

for (const { code: campus } of campuses)
  test(
    "Discovery confines " + campus + " to its own published program options",
    () => {
      assert.equal(resolveDiscoveryCampus(campuses, campus), campus);
      const source = fixture({ children: ["CSE 1223"] }, { campus });
      source.tree.program.campuses = [campus];
      const plan = projectReference(source.plan, source.tree);
      const options = {
        ...initialOptions,
        mode: "requirements",
        program: plan.programs[0].id,
        rule: plan.requirements[1].id,
      };
      const index = fixtureIndex();
      const row = index.candidates[0];
      Object.assign(row.course, {
        subject: "CSE",
        catalogNumber: "1223",
        description: "Introduction.",
      });
      Object.assign(index, { campus, candidates: [row] });
      const rows = () =>
        recommend(
          index,
          "course",
          options,
          localEvidence(index, plan, options.program, options.rule),
        );
      assert.equal(rows().length, 1);
      index.campus = campus === "COL" ? "NWK" : "COL";
      assert.equal(rows().length, 0);
    },
  );
