import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record, course, clause } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
function student(college = "Arts and Sciences", program = "TEST-BA") {
  const f = fixture("TEST 2100");
  Object.assign(f.tree.program, {
    college,
    code: program,
    degree: program.endsWith("-BA")
      ? "Bachelor of Arts"
      : "Bachelor of Science",
    category: "major",
  });
  Object.assign(f.options, {
    limit: 17,
    priorCredits: 95,
    degree: {
      entry: "1268",
      graduation: "1302",
      admission: "admitted",
      education: "auto",
    },
  });
  return f;
}
function add(f, code, tags, hours = 3, rules = []) {
  f.catalog.offerings.push(
    ...fixture(code, { [code]: { tags, credits: hours, rules } }).catalog
      .offerings,
  );
}
const by = (r, tag) => r.degree.find((d) => d.key === tag);
test("AU26 ASC BA pairs Civic with another non-Civic course in the same Foundation", () => {
  const f = student();
  add(f, "HISTORY 2003", ["CIV", "F4"]);
  add(f, "CIVICLL 2020", ["CIV", "F4"]);
  add(f, "ART 2011", ["F3"]);
  add(f, "HISTORY 2204", ["F4"]);
  record(f, "HISTORY 2003", "completed", "Spring2027");
  const r = solveReference(f);
  assert.deepEqual(by(r, "CIV").codes, ["HISTORY 2003"]);
  assert.deepEqual(by(r, "F4").codes, ["HISTORY 2003"]);
  assert.deepEqual(by(r, "BA").codes, ["HISTORY 2204"]);
  assert.equal(by(r, "BA").tag, "F4");
  assert.ok(!r.picks.some((p) => p.code === "CIVICLL 2020"));
  f.options.degree.entry = "1258";
  assert.equal(by(solveReference(f), "BA"), undefined);
});
test("upper level language proficiency and a selected beginner sequence are alternatives", () => {
  const f = student();
  for (const sub of ["SPANISH", "FRENCH"])
    for (const n of [1101, 1102, 1103]) add(f, sub + " " + n, ["F8"], 4);
  const undecided = solveReference(f);
  assert.equal(by(undecided, "F8").state, "missing");
  f.options.degree.language = "FRENCH";
  const r = solveReference(f);
  const french = r.picks.filter((p) => p.code.startsWith("FRENCH"));
  assert.deepEqual(
    french.map((p) => p.code),
    ["FRENCH 1101", "FRENCH 1102", "FRENCH 1103"],
  );
  assert.equal(new Set(french.map((p) => p.term)).size, 3);
  assert.equal(by(r, "F8").state, "suggested");
  record(f, "SPANISH 1103", "completed", "Spring2027", 4);
  const s = solveReference(f);
  assert.ok(!s.picks.some((p) => p.code.startsWith("FRENCH")));
  assert.equal(by(s, "F8").state, "completed");
});
test("engineering reflection is embedded and HRS uses its own course if listed", () => {
  for (const [college, code] of [
    ["Engineering", "CSENG-BS"],
    ["Arts and Sciences", "CPTRINF-BS"],
    ["Health & Rehabilitation Sci", "HSPROG-BS"],
  ]) {
    const f = student(college, code);
    add(f, "GENED 1201", ["S1"], 1);
    record(f, "GENED 1201", "completed", "Autumn2026", 1);
    add(f, "GENED 4001", ["S2"], 1);
    add(f, "HTHRHSC 4001", ["S2"], 1);
    const r = solveReference(f);
    assert.ok(!r.picks.some((p) => p.code === "GENED 4001"));
    if (code === "HSPROG-BS")
      assert.deepEqual(by(r, "S2").codes, ["HTHRHSC 4001"]);
    else assert.equal(by(r, "embedded").state, "review");
  }
});
test("a missing transfer date can never clear a dated geology exclusion by itself", () => {
  const f = student("Business", "INFOSYS-BS");
  add(f, "EARTHSC 1121", ["F5"]);
  add(f, "EARTHSC 1200", ["F5"], 1, [
    clause(course("EARTHSC 1121"), "prerequisite_or_concurrent"),
    clause(null, "exclusion", {
      mentions: ["EARTHSC 1121"],
      text: "Not open to students with credit for EarthSc 1121 prior to Au 21.",
    }),
  ]);
  record(f, "EARTHSC 1121", "completed", null);
  f.plan.semesters[0].creditOrigin = "transfer";
  const r = solveReference(f);
  assert.equal(by(r, "F5").state, "partial");
  assert.ok(!r.picks.some((p) => p.code === "EARTHSC 1200"));
  f.options.degree.recentEarthScience = true;
  const next = solveReference(f);
  assert.ok(
    next.picks.some((p) => p.code === "EARTHSC 1200" && p.review.length > 0),
  );
  assert.throws(
    () => applyReferenceSchedule(f, next, () => "id"),
    /confirm_conditions/,
  );
});
