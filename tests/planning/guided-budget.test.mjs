import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  record,
  clause,
  course,
  rule,
} from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";

function build(target = 12) {
  const f = fixture("TEST 2100");
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    college: "Example",
    category: "major",
  });
  Object.assign(f.options, {
    limit: 6,
    heavyLimit: 20,
    sensitive: [],
    degree: {
      entry: "1268",
      graduation: "1288",
      admission: "admitted",
      education: "auto",
      target,
      complete: true,
    },
  });
  for (const code of [
    "COMM 2200",
    "HISTORY 3310",
    "PSYCH 2400",
    "GEOG 3310",
    "ENR 2170",
  ]) {
    f.catalog.offerings.push(...fixture(code).catalog.offerings);
  }
  return f;
}
const elective = (x) => x.path.startsWith("degree/elective/");
test("offer optional breadth seats from fixed live rows but allocate only explicit major courses", () => {
  const f = build();
  const r = solveReference(f);
  assert.equal(r.budget.goal, 12);
  assert.equal(r.budget.projected, 12);
  assert.equal(r.picks.filter(elective).length, 3);
  assert.ok(r.picks.filter(elective).every((p) => p.conditional));
  assert.equal(r.budget.remaining, 0);
  let n = 0;
  const plan = applyReferenceSchedule(f, r, () => "elective-" + ++n, {
    acknowledge: true,
  });
  assert.equal(plan.allocations.length, 1);
  assert.deepEqual(
    plan.semesters.flatMap((s) => s.courses.map((c) => c.subject)),
    ["TEST"],
  );
  assert.ok(r.degree.some((d) => d.state === "missing"));
});
test("the optional pool avoids unverified hours, repeats, reserved seats and uncertain prerequisites", () => {
  const f = build();
  record(f, "PSYCH 2400", "completed", "Autumn2026");
  for (const row of f.catalog.offerings) {
    if (row.code === "COMM 2200") row.status = "variable";
    if (row.code === "HISTORY 3310") row.verifiedRules = false;
    if (row.code === "ENR 2170") row.rules = [clause(course("ENR 1101"))];
  }
  const r = solveReference(f);
  assert.equal(r.budget.earned, 3);
  assert.equal(r.budget.projected, 9);
  assert.equal(r.budget.remaining, 3);
  assert.deepEqual(
    r.picks.filter(elective).map((p) => p.code),
    ["GEOG 3310"],
  );
  assert.ok(r.gaps.every((g) => !g.path.startsWith("degree/elective/")));
});
test("named interests can prioritize an eligible subject but not override a workload limit", () => {
  const f = build(6);
  f.options.degree.interests = ["PSYCH"];
  assert.equal(solveReference(f).picks.find(elective)?.code, "PSYCH 2400");
  f.options.sensitive = ["PSYCH"];
  f.options.heavyLimit = 0;
  assert.notEqual(solveReference(f).picks.find(elective)?.code, "PSYCH 2400");
});
test("prior enrollment is conditional in the budget, never earned or usable as a standing waiver", () => {
  const f = build();
  record(f, "GEOG 1140", "in-progress", "Autumn2026", 3);
  const r = solveReference(f);
  assert.equal(r.budget.carry, 3);
  assert.equal(r.budget.earned, 0);
  assert.equal(r.priorCredits, 0);
  assert.equal(r.picks.filter(elective).length, 2);
  assert.equal(r.budget.projected, 12);
});
test("the available ceiling wins over a credit target, preserving required seats before optional ones", () => {
  const f = build(121);
  f.options.count = 1;
  const r = solveReference(f);
  assert.equal(r.terms[0].load, 6);
  assert.ok(r.picks.some((p) => p.code === "TEST 2100"));
  assert.equal(r.budget.remaining, 115);
  assert.equal(r.budget.beyondCapacity, 115);
  f.options.degree.complete = false;
  assert.equal(solveReference(f).picks.filter(elective).length, 0);
});
test("a supplemental seat cannot resolve a named major or missing GE group", () => {
  const f = build(6);
  f.options.degree.interests = ["PSYCH"];
  for (const row of f.catalog.offerings)
    if (row.code === "PSYCH 2400") row.tags = ["F5"];
  f.tree.nodes[0].options = ["TEST 3100"];
  const r = solveReference(f);
  assert.ok(r.gaps.length);
  assert.equal(r.matches.length, 0);
  assert.equal(r.degree.find((x) => x.key === "F5").state, "missing");
  assert.equal(r.budget.projected, 0);
  assert.equal(r.budget.paused, "unknown-major");
});
test("a 1.5 credit shortfall does not get silently rounded up when there is no room", () => {
  const f = build(7.5);
  f.options.limit = 6;
  f.options.count = 1;
  const r = solveReference(f);
  assert.equal(r.budget.remaining, 1.5);
  assert.equal(r.budget.beyondCapacity, 1.5);
});

test("a free elective never displaces a required course in its only season", () => {
  const f = build(6);
  for (const row of f.catalog.offerings)
    if (row.code === "TEST 2100") row.code = "TEST 4100";
  for (const n of f.tree.nodes)
    n.options = n.options.map((c) => (c === "TEST 2100" ? "TEST 4100" : c));
  f.options.limit = 3;
  f.options.count = 2;
  f.catalog.offerings = f.catalog.offerings.filter(
    (o) => o.term === "1272" && ["TEST 4100", "COMM 2200"].includes(o.code),
  );
  assert.deepEqual(
    solveReference(f).picks.map((p) => p.code),
    ["TEST 4100"],
  );
});

test("a regional-only plan still schedules local requirements, never filling the Columbus gap with electives", () => {
  const f = build(12);
  Object.assign(f.tree.program, {
    code: "INFOSYS-BS",
    id: 918,
    campuses: ["MNS", "COL"],
    college: "Business",
  });
  Object.assign(f.catalog, { programId: 918, campus: "MNS" });
  for (const row of f.catalog.offerings) row.campus = "MNS";
  const r = solveReference(f);
  assert.equal(r.budget.paused, "columbus-required");
  assert.equal(r.budget.breadth, 0);
  assert.equal(r.budget.remaining, 9);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["TEST 2100"],
  );
  assert.ok(r.picks.every((p) => p.campus === "MNS"));
  const col = structuredClone(f.catalog);
  col.campus = "COL";
  for (const row of col.offerings) row.campus = "COL";
  f.catalogs = [col];
  f.options.campuses = { 1278: "COL", 1282: "COL", 1288: "COL" };
  const after = solveReference(f);
  assert.equal(after.budget.paused, undefined);
  assert.equal(after.budget.breadth, 9);
});
test("an inaccessible named required course reserves its real fixed hours before optional electives", () => {
  const f = build(12);
  f.tree = fixture({ children: ["TEST 2100", "TEST 3100"] }).tree;
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    college: "Example",
    category: "major",
  });
  f.catalog.offerings.push(
    ...fixture("TEST 3100", {
      "TEST 3100": { credits: 6, rules: [clause(course("TEST 2000"))] },
    }).catalog.offerings,
  );
  const r = solveReference(f);
  assert.equal(r.budget.breadth, 3);
  assert.equal(r.budget.remaining, 6);
  assert.ok(r.gaps.some((x) => x.title === "TEST 3100"));
});

test("a regional degree listing cannot justify substituting free credits for a missing seminar", () => {
  const f = build(12);
  f.tree = fixture({
    children: [
      "TEST 2100",
      {
        title: "Upper-level seminar",
        options: ["HISTORY 4255", "HISTORY 4245"],
      },
    ],
  }).tree;
  Object.assign(f.tree.program, {
    code: "HISTORY-BA",
    degree: "Bachelor of Arts",
    id: 817,
    campuses: ["MNS", "COL"],
    college: "Arts and Sciences",
    category: "major",
  });
  Object.assign(f.catalog, { programId: 817, campus: "MNS" });
  for (const row of f.catalog.offerings) row.campus = "MNS";
  const r = solveReference(f);
  assert.ok(
    r.gaps.some(
      (g) => g.kind === "unavailable" && g.title === "Upper-level seminar",
    ),
  );
  assert.equal(r.budget.paused, "regional-gaps");
  assert.equal(r.budget.breadth, 0);
  assert.equal(r.budget.remaining, 9);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["TEST 2100"],
  );
});

test("an unavailable OR of individual courses reports its group, never an arbitrary honors requirement", () => {
  const f = build(12);
  f.tree = fixture({
    children: [
      "TEST 2100",
      {
        title: "Senior capstone",
        children: ["BUSMHR 4490H", "BUSMHR 4490"],
        rules: [rule("anyxof", 1, "children")],
      },
    ],
  }).tree;
  const r = solveReference(f);
  assert.ok(!r.gaps.some((g) => g.title === "BUSMHR 4490H"));
  assert.deepEqual(r.gaps.find((g) => g.title === "Senior capstone")?.options, [
    "BUSMHR 4490",
    "BUSMHR 4490H",
  ]);
  f.catalog.offerings.push(...fixture("BUSMHR 4490").catalog.offerings);
  const other = solveReference(f);
  assert.ok(!other.gaps.length);
  assert.ok(other.picks.some((p) => p.code === "BUSMHR 4490"));
});
test("an unmet six-credit group keeps its one placeable course and reports the remaining options once", () => {
  const f = build(12);
  f.tree = fixture({
    children: [
      {
        title: "Supporting electives",
        children: ["TEST 2100", "TEST 4300", "TEST 4310", "TEST 4390"],
        rules: [rule("anyxof", 1, "children"), rule("minxunits", 6, "credits")],
      },
    ],
  }).tree;
  const r = solveReference(f);
  assert.ok(r.picks.some((p) => p.code === "TEST 2100"));
  assert.equal(r.gaps.length, 1);
  assert.deepEqual(r.gaps[0].options, ["TEST 4300", "TEST 4310", "TEST 4390"]);
});
