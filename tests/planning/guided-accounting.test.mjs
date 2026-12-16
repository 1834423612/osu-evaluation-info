import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record } from "./reference-fixtures.mjs";
import {
  prepareStudy,
  recordedHours,
} from "../../src/lib/planning/reference-profile.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { campusFeasibility } from "../../src/lib/planning/campus-feasibility.ts";
import { scale } from "../../src/lib/planning/reference-optimizer.ts";

function student(spec = "TEST 3140") {
  const f = fixture(spec);
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    college: "Business",
    category: "major",
  });
  Object.assign(f.options, {
    limit: 16,
    sensitive: [],
    heavyLimit: 20,
    degree: {
      entry: "1268",
      graduation: "1288",
      admission: "admitted",
      education: "auto",
      target: 16,
      complete: true,
    },
  });
  return f;
}
const x = "COMPSTD 2264",
  y = "ENGLISH 2264";
test("cross-listing is one credit in prior standing, never an implied prerequisite or a repeat suggestion", () => {
  const f = student(y);
  record(f, x, "completed", "Autumn2026", 3);
  assert.equal(recordedHours(f.plan, "1272"), 3);
  const p = solveReference(f);
  assert.equal(
    p.picks.some((q) => q.code === y),
    false,
  );
  assert.equal(
    p.matches.some((q) => q.code === x),
    false,
  );
  assert.ok(p.checks.some((q) => q.title === y && q.detail === x));
  record(f, y, "completed", "Autumn2026", 3);
  record(f, "ENGLISH 2264.01", "completed", "Autumn2026", 3);
  assert.equal(recordedHours(f.plan, "1272"), 6);
  assert.equal(solveReference(f).budget.earned, 6);
});
test("both attempts consume capacity, but credit, transfer estimate and standing cannot grow twice", () => {
  const f = student();
  Object.assign(f.catalog, { campus: "MNS" });
  for (const o of f.catalog.offerings) o.campus = "MNS";
  f.tree.program.campuses = ["MNS", "COL"];
  for (const code of [x, y]) record(f, code, "completed", "Spring2027", 3);
  const profile = prepareStudy(f),
    p = solveReference(f);
  assert.equal(profile.base[0].amount / scale, 6);
  assert.equal(profile.base[0].unverified / scale, 3);
  assert.equal(p.budget.placed, 3);
  const report = campusFeasibility(f, { ...p, picks: [] });
  assert.equal(report.transition.earned, 3);
});
test("earlier earned, in-progress and current records use one denominator for a known cross-listing", () => {
  const f = student();
  record(f, y, "completed", "Summer2026", 3);
  record(f, x, "in-progress", "Autumn2026", 3);
  record(f, x, "completed", "Spring2027", 3);
  const b = solveReference(f).budget;
  assert.deepEqual([b.earned, b.carry, b.placed], [3, 0, 0]);
});
test("the optimizer cannot spend two seats on both versions of a cross-listing", () => {
  const f = student({ children: [x, y] });
  const p = solveReference(f);
  assert.equal(p.picks.filter((q) => [x, y].includes(q.code)).length, 1);
  assert.ok(p.gaps.some((g) => g.title === x || g.title === y));
  assert.equal(p.budget.projected, 3);
});
test("an outside transfer of a matching course number alone is not a matched institutional survey", () => {
  const f = student({
    children: [
      { title: "University Survey", options: ["BUSADM 1100"] },
      "TEST 2300",
    ],
  });
  for (const o of f.catalog.offerings)
    if (o.code === "BUSADM 1100") o.credits = o.min = o.max = 1;
  record(f, "BUSADM 1100", "completed", "Autumn2026", 1);
  f.plan.semesters[0].creditOrigin = "transfer";
  const result = solveReference(f);
  assert.ok(!result.matches.some((m) => m.code === "BUSADM 1100"));
  assert.ok(!result.matched.some((m) => m.code === "BUSADM 1100"));
  assert.ok(result.gaps.some((g) => g.title === "University Survey"));
  record(f, "BUSADM 1100", "in-progress", "Spring2027", 1, { repeated: true });
  const next = solveReference(f);
  assert.ok(next.matched.some((m) => m.code === "BUSADM 1100"));
  assert.ok(
    !next.matches.some(
      (m) => m.status === "completed" && m.code === "BUSADM 1100",
    ),
  );
});
