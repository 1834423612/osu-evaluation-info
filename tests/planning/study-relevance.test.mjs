import test from "node:test";
import assert from "node:assert/strict";
import { fixture, rule } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";

import {
  electiveSignals,
  studyRelevance,
} from "../../src/lib/planning/study-relevance.ts";

function study(title, interests = [], spec = "TEST 1001") {
  const input = fixture(spec);
  Object.assign(input.tree.program, {
    title,
    career: "UGRD",
    category: "major",
    college: "Business",
    degree: "Bachelor of Science",
  });
  input.options.degree = {
    entry: "1268",
    graduation: "1288",
    admission: "admitted",
    education: "new",
    interests,
  };
  input.options.sensitive = [];
  input.options.limit = 18;
  const add = (code, title, tags = [], credits = 3) => {
    for (const term of input.catalog.terms)
      input.catalog.offerings.push({
        ...input.catalog.offerings[0],
        term,
        code,
        title,
        tags,
        courseId: code,
        credits,
        min: credits,
        max: credits,
      });
  };
  return { input, add };
}
const picks = (input) => solveReference(input).picks.map((p) => p.code);
test("an otherwise equal GE can follow the program topic without changing membership", () => {
  const { input, add } = study("Information Systems");
  add("ART 2110", "Art and Culture", ["F3"]);
  add("MEDIA 2120", "Digital Culture and Privacy", ["F3"]);
  add("CSE 1111", "Computer Security");
  assert.deepEqual(picks(input).sort(), ["MEDIA 2120", "TEST 1001"]);
  input.tree.program.title = "Art Education";
  assert.deepEqual(picks(input).sort(), ["ART 2110", "TEST 1001"]);
  input.options.degree.interests = ["media"];
  assert.ok(picks(input).includes("MEDIA 2120"));
  input.options.sensitive = ["MEDIA"];
  assert.ok(picks(input).includes("ART 2110"));
});
test("student interests guide equal-cost themes, even when their eligible bundle comes later", () => {
  const { input, add } = study("English", ["SCI"]);
  add("CLAS 2090", "Culture", ["T2", "H1"], 4);
  add("SCI 2091", "Materials", ["T4", "H1"], 4);
  assert.ok(picks(input).includes("SCI 2091"));
  assert.ok(!picks(input).includes("CLAS 2090"));
  input.options.degree.theme = "T2";
  assert.ok(picks(input).includes("CLAS 2090"));
});
test("an interest influences equivalent BDP alternatives but cannot authorize a new course", () => {
  const { input, add } = study("Arts", ["SOC"], {
    title: "Approved alternatives",
    options: ["ABC 1201", "SOC 2100"],
    rules: [rule("xfromcourseset", 1, "courses")],
  });
  add("SOC 1000", "Curated topic");
  assert.deepEqual(picks(input), ["SOC 2100"]);
  input.options.heavyLimit = 0;
  input.options.sensitive = ["SOC"];
  assert.deepEqual(picks(input), ["ABC 1201"]);
});
test("with no meaningful topic, the result stays deterministic", () => {
  const { input, add } = study("Unknown");
  add("LEE 2288", "Test", ["F3"]);
  add("AAA 2234", "Other", ["F3"]);
  const first = picks(input);
  input.catalog.offerings.reverse();
  assert.deepEqual(picks(input), first);
});

test("a wildcard cannot suppress the priority of a named core and does not favor unrelated five-hour intensives", () => {
  const { input } = study("Information Systems", [], {
    children: [
      "CSE 1010",
      "CSE 2020",
      {
        title: "Technical Electives",
        options: [
          "CSE 1010",
          "CSE 3030",
          "FLY 2100",
          ...Array.from({ length: 20 }, (_, i) => "SCI " + (3000 + i)),
        ],
      },
    ],
  });
  const e = electiveSignals(
    input.tree,
    studyRelevance(input.tree.program, input.options.degree),
  );
  assert.ok(!e.pool.has("CSE 1010"));
  assert.equal(e.cost("CSE 1010", "Technology", 5, true), 0);
  assert.ok(
    e.cost("CSE 3030", "Languages", 3, true) <
      e.cost("SCI 3000", "General", 3, true),
  );
  assert.equal(e.cost("CSE 3030", "Languages", 3, false), 0);
  assert.ok(
    e.cost("FLY 2100", "Private Pilot", 5, true) >
      e.cost("SCI 3000", "General", 3, true),
  );
});
