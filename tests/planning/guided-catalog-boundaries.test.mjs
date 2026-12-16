import assert from "node:assert/strict";
import test from "node:test";
import { fixture, clause, record } from "./reference-fixtures.mjs";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
const options = {
  degree: {
    entry: "1268",
    graduation: "1288",
    education: "legacy",
    admission: "admitted",
  },
};
const exclude = (text, mentions) =>
  clause(null, "exclusion", { text, mentions, parse: "mentions_only" });
const prerequisite = (text, mentions, kind = "prerequisite") =>
  clause(null, kind, { text, mentions, parse: "mentions_only" });

test("numeric exclusions prevent a math course after the cutoff, not the normal forward sequence", () => {
  for (const [code, threshold, later, text] of [
    [
      "MATH 1148",
      "1150",
      "MATH 1151",
      "Not open to students with credit for 1144, or for Math courses numbered 1150 (150) or above.",
    ],
    [
      "MATH 2173",
      "2173",
      "MATH 2568",
      "Not open to students with credit for 2153, or for any Math course 2173 or above, or for any quarter-system Math course 254.xx or above.",
    ],
  ]) {
    const f = fixture(
      { children: [code, later, "OTHER 4580"] },
      { options, [code]: { rules: [exclude(text, ["MATH " + threshold])] } },
    );
    const r = solveReference(f),
      term = (c) => r.picks.find((p) => p.code === c)?.term;
    assert.equal(r.picks.length, 3);
    assert.ok(term(code) < term(later));
    record(f, later, "completed", "Autumn2026");
    assert.equal(
      solveReference(f).picks.some((p) => p.code === code),
      false,
    );
    assert.equal(
      solveReference(f).picks.some((p) => p.code === "OTHER 4580"),
      true,
    );
  }
});
test("a generic exclusion resolves only established catalog families, including fixed prior records", () => {
  const rule = exclude("Not open to students with credit for Stat 1450.", [
    "STAT 1450",
  ]);
  const f = fixture(
    { children: ["ANIMSCI 2260", "STAT 1450.02"] },
    { options, "ANIMSCI 2260": { rules: [rule] } },
  );
  record(f, "STAT 1450.02", "completed", "Autumn2026");
  assert.equal(solveReference(f).picks.length, 0);
  rule.mentions = ["ECON 4001"];
  const g = fixture("ANIMSCI 2260", {
    options,
    "ANIMSCI 2260": { rules: [rule] },
  });
  record(g, "ECON 4001.01", "completed", "Autumn2026");
  assert.equal(solveReference(g).picks.length, 1);
});
test("bare and qualified course numbers in one prerequisite can refer to two different subjects", () => {
  const text =
    "Prereq: 2200.01 (200) and 2200.02, or 2300H (200H); and 2260 (260), HCS 2260 (260), Stat 1450 (145), or AEE 387.";
  const deps = [
    "ANIMSCI 2200.01",
    "ANIMSCI 2200.02",
    "ANIMSCI 2260",
    "HCS 2260",
    "STAT 1450",
    "ANIMSCI 2300H",
  ];
  const f = fixture(
    { children: [...deps.slice(0, 3), "ANIMSCI 3150"] },
    { options, "ANIMSCI 3150": { rules: [prerequisite(text, deps)] } },
  );
  for (const c of ["STAT 1450.01", "HCS 2260"])
    f.catalog.offerings.push(...fixture(c).catalog.offerings);
  const r = solveReference(f);
  const actual = r.picks.find((c) => c.code === "ANIMSCI 3150");
  assert.deepEqual(actual.prerequisites.sort(), deps.slice(0, 3));
  assert.equal(r.picks.length, 4);
  assert.ok(actual.review.includes(text));
});
test("a self-contained standing clause uses earlier credits even when the courses can be concurrent", () => {
  const ability = prerequisite(
    "Prereq or concur: 2210; and Sr standing; and enrollment in TEST major.",
    ["TEST 2210"],
    "prerequisite_or_concurrent",
  );
  const f = fixture(
    { children: ["TEST 2210", "TEST 4410"] },
    {
      options: { ...options, priorCredits: 87 },
      "TEST 4410": { rules: [ability] },
    },
  );
  const r = solveReference(f);
  assert.equal(r.picks.length, 2);
  assert.equal(r.picks[1].minimumPrior, 90);
  assert.ok(r.picks[1].term > r.picks[0].term);
  ability.text =
    "Prereq or concur: 2210; and Sr standing; or permission of instructor.";
  assert.ok(!prepareStudy(f).slots.get("TEST 4410")[0].minPrior);
});
test("a nested university survey belongs at the beginning even when its parent lists no course", () => {
  const f = fixture(
    {
      children: [
        { title: "University Survey", children: ["TEST 1100"] },
        "TEST 1110",
      ],
    },
    { options },
  );
  const r = solveReference(f);
  assert.ok(r.picks.find((p) => p.code === "TEST 1100").introductory);
  assert.equal(r.picks.find((p) => p.code === "TEST 1100").term, "1272");
});
test("an explicit .xx exclusion reaches siblings and prior records, with no accidental alias", () => {
  const make = () =>
    fixture(
      { children: ["BIOLOGY 3501.02", "BIOLOGY 3501.04", "BIOLOGY 3502.04"] },
      {
        "BIOLOGY 3501.02": {
          rules: [
            {
              kind: "exclusion",
              text: "Not open to students with credit for 3401 or 3501.xx.",
              parse: "mentions_only",
              mentions: ["BIOLOGY 3501.XX"],
              expression: null,
            },
          ],
        },
        options: {
          degree: {
            entry: "1268",
            graduation: "1288",
            education: "auto",
            admission: "admitted",
          },
        },
      },
    );
  const f = make();
  const placed = solveReference(f).picks;
  assert.equal(
    placed.filter((p) => p.code.startsWith("BIOLOGY 3501.")).length,
    1,
  );
  assert.ok(placed.some((p) => p.code === "BIOLOGY 3502.04"));
  record(f, "BIOLOGY 3501.04", "completed", "Autumn2026");
  assert.ok(!solveReference(f).picks.some((p) => p.code === "BIOLOGY 3501.02"));
});
test("MATH 2415 needs a calculus route or the complete linear algebra pair", () => {
  const make = (children) =>
    fixture(
      { children: ["MATH 2415", ...children] },
      {
        "MATH 2415": {
          rules: [
            prerequisite(
              "Prereq: 2153, 2162.xx, 2173, 2182H, 4182H, 254.xx, 263.xx, 263.01H, or 264H; or 2568 and either 1172 or 1544 (154).",
              "2153 2162.XX 2173 2182H 4182H 2568 1172 1544"
                .split(" ")
                .map((n) => "MATH " + n),
            ),
          ],
        },
        options,
      },
    );
  for (const before of [
    ["MATH 2153"],
    ["MATH 2173"],
    ["MATH 1172", "MATH 2568"],
  ]) {
    const r = solveReference(make(before)),
      term = (c) => r.picks.find((p) => p.code === c)?.term;
    assert.ok(before.every((c) => term(c) < term("MATH 2415")));
  }
  assert.equal(
    solveReference(make(["MATH 2568"])).picks.some(
      (p) => p.code === "MATH 2415",
    ),
    false,
  );
});
