import assert from "node:assert/strict";
import { test } from "node:test";
import {
  explorationFields,
  explorationMatch,
  fieldSources,
} from "../../src/lib/planning/exploration-fields.ts";
import snapshot from "../../src/lib/planning/exploration-snapshot.json" with { type: "json" };

test("all reviewed areas preserve independently listed programs and provide distinct official source URLs", () => {
  const areas = snapshot.tracks
    .filter((t) => t.code !== "EXPLORING")
    .map((t) => t.code);
  assert.deepEqual(
    snapshot.fields.map((f) => f.code),
    areas,
  );
  assert.equal(new Set(fieldSources).size, fieldSources.length);
  for (const field of snapshot.fields) {
    assert.ok(field.listed.length >= 15);
    assert.ok(field.url.startsWith("https://exploration.osu.edu/"));
    for (const code of [...field.listed, ...field.criteria]) {
      const matches = explorationFields(code);
      assert.equal(matches.filter((m) => m.code === field.code).length, 1);
      const match = matches.find((m) => m.code === field.code);
      assert.equal(match.kind, "listed");
      assert.ok(fieldSources.includes(match.source));
      assert.equal(
        match.source,
        field.listed.includes(code) ? field.url : snapshot.urls.criteria,
      );
    }
  }
  assert.deepEqual(
    explorationFields("DATA-BS")
      .map((r) => r.code)
      .sort(),
    ["HLTHPR-PRE", "MIEXPL-PRE", "SCITEC-PRE"],
  );
  assert.deepEqual(
    explorationFields(" INFOSYS-bs ")
      .map((r) => r.code)
      .sort(),
    ["MIEXPL-PRE", "SCITEC-PRE"],
  );
  assert.equal(explorationMatch("SOCWORK-BS", "EDUPUB-PRE"), "listed");
  assert.equal(explorationMatch("SOCWORK-BS", "HLTHPR-PRE"), "listed");
  assert.equal(explorationMatch("SOCWORK-BS", "BCC-PRE"), "listed");
});
test("related suggestions preserve degree variants and do not promote pre-majors or classify by substring", () => {
  for (const code of ["NURSING-BS", "RNNURS-BS"])
    assert.equal(explorationMatch(code, "HLTHPR-PRE"), "listed");
  for (const code of ["LPNNURS-BS", "ACCLNUR-BS", "HWIH-BS"])
    assert.equal(explorationMatch(code, "HLTHPR-PRE"), "related");
  assert.equal(explorationMatch("PLHLTHM-BS", "HLTHPR-PRE"), undefined);
  assert.equal(explorationMatch("PLHLTHM-BS", "SCITEC-PRE"), "related");
  assert.equal(explorationMatch("ECONBUS-BS", "BCC-PRE"), undefined);
  assert.equal(explorationMatch("ECON-BS", "BCC-PRE"), "listed");
  assert.equal(explorationMatch("INFOSYS-BS", "EXPLORING"), undefined);
  for (const code of ["PSPASC-BA", "PSPASC-BS", "ASSOC-AA", "ASOCONL-AA"])
    assert.deepEqual(
      explorationFields(code).map((r) => r.code),
      ["EXPLORING"],
    );
  for (const code of [
    "DATA-PRE",
    "NUR-PRE",
    "GENERAL",
    "NURSING-MN",
    "NURSING-BS-INVENTED",
    "constructor",
    "__proto__",
    "",
  ])
    assert.deepEqual(explorationFields(code), []);
});
