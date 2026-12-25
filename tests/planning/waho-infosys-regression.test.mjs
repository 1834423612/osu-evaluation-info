// Run from the repository root with Node 24.
// node --test tests/planning/waho-infosys-regression.test.mjs
// Synthetic constraints, no student records, no network, no enrollment claims.
// CASE tests express behavior to preserve. SNAPSHOT tests characterize v2.14.0
// limitations. Update their expected values when the relevant policies change.
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course, record } from "./reference-fixtures.mjs";
import {
  solveReference,
  completionImpact,
} from "../../src/lib/planning/reference-solver.ts";
import { campusIndex } from "../../src/lib/planning/study-campus.ts";
import { visitConflict } from "../../src/lib/planning/campus-feasibility.ts";
import { studyExport } from "../../src/lib/planning/study-export.ts";

const java = "CSE 1223",
  data = "CSE 2123",
  math = "MATH 2366";
const db = "CSE 3241",
  requirements = "CSE 3232",
  foundations = "ACCTMIS 3620";
const commerce = "ACCTMIS 4660";
const terms = ["1288", "1292", "1298", "1302", "1308", "1312"];
const both = (...codes) => clause({ op: "all", args: codes.map(course) });
function chain(count, missed = false) {
  return fixture(
    { children: [java, data, math, db, requirements] },
    {
      terms,
      options: { start: terms[0], count, limit: 15 },
      [math]: {
        terms: missed ? ["1302", "1312"] : ["1292", "1302", "1312"],
        credits: 2,
      },
      [data]: { rules: [clause(course(java))] },
      [db]: { rules: [both(data, math)] },
      [requirements]: { rules: [clause(course(db))] },
    },
  );
}
test("CASE 01 | the four-term technical chain fits at the boundary", () => {
  const r = solveReference(chain(4));
  assert.deepEqual(r.gaps, []);
  assert.deepEqual(Object.fromEntries(r.picks.map((p) => [p.code, p.term])), {
    [java]: "1288",
    [data]: "1292",
    [math]: "1292",
    [db]: "1298",
    [requirements]: "1302",
  });
});
test("CASE 02 | losing the first spring leaves two technical courses unresolved", () => {
  const r = solveReference(chain(4, true));
  assert.deepEqual(
    r.gaps.map((g) => g.title).sort(),
    [db, requirements].sort(),
  );
  assert.ok(!r.picks.some((p) => p.code === db || p.code === requirements));
});
test("CASE 03 | delay depends on the horizon, with no summer in this scenario", () => {
  const short = completionImpact(chain(4), math, 1);
  assert.equal(short.delay, null);
  const long = completionImpact(chain(6), math, 1);
  assert.deepEqual(
    [long.current.term, long.later.term, long.delay],
    ["1302", "1312", 2],
  );
});
// Isolate the disputed OR branch. Treat other prerequisites as already satisfied.
// Registrar AU25 change: https://registrar.osu.edu/media/vwbasnmc/03-2025-march-circulating-form.pdf
// Fisher list: https://fisher.osu.edu/undergraduate/academics/specializations/information-systems
for (const [alternative, ok] of [
  [foundations, true],
  ["ACCTMIS 3610", false],
]) {
  test(
    "CASE | 4660 with " +
      alternative +
      " OR 3241, concurrent 3241 cannot act as prior credit",
    () => {
      const f = fixture(
        { children: [foundations, commerce, db] },
        {
          terms,
          options: { start: terms[0], count: 4, limit: 15 },
          [foundations]: { terms: ["1288"] },
          [db]: { terms: ["1298"] },
          [commerce]: {
            terms: ["1298"],
            rules: [
              clause({ op: "any", args: [course(alternative), course(db)] }),
            ],
          },
        },
      );
      const r = solveReference(f);
      assert.equal(
        r.picks.some((p) => p.code === commerce),
        ok,
      );
      assert.equal(
        r.gaps.some((g) => g.title === commerce && g.kind === "prior"),
        !ok,
      );
    },
  );
}
test("SNAPSHOT | two distinct search limits become indistinguishable in the public review", () => {
  const f = chain(4);
  const time = solveReference(f, { deadline: 0 }),
    nodes = solveReference(f, { nodes: 0 });
  assert.ok(time.report.limitedBy.includes("time"));
  assert.ok(nodes.report.limitedBy.includes("nodes"));
  const review = (r) => studyExport(f, r, "en").review;
  assert.deepEqual(review(time), review(nodes));
  assert.equal(review(time).limited, true);
  // v2: check separate allowlisted reason codes, never export raw private notes.
});
test("SNAPSHOT | latest matching season is the sole offering used for prediction", () => {
  for (const [history, chosen] of [
    [["1258"], false],
    [["1268"], true],
    [["1258", "1268"], true],
  ]) {
    const f = fixture(
      { children: [java] },
      {
        terms: ["1258", "1268", "1272"],
        options: { start: "1278", count: 3, forecast: true },
        [java]: { terms: history },
      },
    );
    assert.equal(campusIndex(f).observed("1278"), "1268");
    const r = solveReference(f);
    assert.equal(
      r.picks.some((p) => p.code === java),
      chosen,
    );
    if (chosen)
      assert.equal(r.picks.find((p) => p.code === java).credits, null);
    else assert.ok(r.gaps.some((g) => g.title === java));
  }
});
// These probes isolate visitConflict, not placement validation or the registrar.
function visit(local, away, prior = 30) {
  const courseRows = [...local, ...away];
  const routes = courseRows.map(([code, credits], i) => ({
    code,
    credits,
    campus: i < local.length ? "MNS" : "COL",
    term: "1282",
    observedTerm: "1272",
  }));
  const f = fixture(
    { children: routes.map((o) => o.code) },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      ...Object.fromEntries(
        courseRows.map(([code, credits]) => [code, { credits }]),
      ),
      options: {
        start: "1282",
        count: 2,
        limit: 18,
        forecast: true,
        campuses: { 1288: "COL" },
        degree: {
          entry: "1268",
          graduation: "1288",
          admission: "pending",
          education: "auto",
          complete: true,
        },
        adjustments: away.map(([code]) => ({
          kind: "place",
          code,
          campus: "COL",
          term: "1282",
          from: "1288",
        })),
      },
    },
  );
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings.map((o) => ({ ...o, campus: "COL" })),
    },
  ];
  record(f, "HIST 1100", "completed", "Autumn2026", 15);
  record(f, "HIST 1101", "completed", "Spring2027", prior - 15);
  return visitConflict(f, {
    picks: routes.map((r) => ({
      ...r,
      credits: null,
      estimatedHours: r.credits,
    })),
  });
}
const home = [
  ["ACCTMIS 2300", 3],
  ["BUSOBA 2320", 3],
  ["BUSOBA 2321", 1.5],
  ["BUSML 3380", 1.5],
];
test("CASE 08 | one visit with 30 prior credits passes, 29 fails", () => {
  assert.equal(visit(home, [[java, 3]]), null);
  assert.equal(visit(home, [[java, 3]], 29)?.code, java);
});
test("SNAPSHOT | a 9+5 plan hits the one-visit guard despite home majority", () => {
  assert.equal(
    visit(home, [
      [java, 3],
      [math, 2],
    ])?.code,
    java,
  );
  // If multiple courses become reviewable, assert a distinct manual-review status.
});
test("SNAPSHOT | 50/50 triggers a visit conflict, a strict majority passes", () => {
  assert.equal(visit([["TEST 1101", 3]], [[java, 3]])?.code, java);
  assert.equal(visit([["TEST 1101", 4]], [[java, 3]]), null);
});
