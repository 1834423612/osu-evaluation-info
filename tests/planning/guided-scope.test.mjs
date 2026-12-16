import assert from "node:assert/strict";
import test from "node:test";
import { fixture, record, course, clause } from "./reference-fixtures.mjs";
import { projectOfferings } from "../../src/lib/planning/reference-offerings.ts";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
const code = "TEST 1122";

test("prune unreachable electives before bounding the route shortlist", () => {
  const choices = Array.from({ length: 24 }, (_, i) => "TEST " + (1100 + i));
  for (const options of [choices, [...choices].reverse()]) {
    const input = fixture(
      { options },
      Object.fromEntries(
        choices
          .filter((c) => c !== code)
          .map((c) => [c, { rules: [clause(course("AWAY 8888"))] }]),
      ),
    );
    assert.deepEqual(
      solveReference(input).picks.map((p) => p.code),
      [code],
    );
  }
});
test("GE attribute projection is public, anchored and distinct", () => {
  const [row] = projectOfferings(
    [
      {
        code,
        term: "1272",
        course_id: "abc",
        offering_number: "1",
        title: "Title",
        lo: "3",
        hi: "3",
        career: "Undergraduate",
        active: "A",
        verified: true,
        tags: ["CIV", "F4", "F4", "H3", "T7", "T89", "GPA", "F9", "S3", "F2x"],
        fetched_at: new Date(),
        clauses: null,
      },
    ],
    "COL",
  );
  assert.deepEqual(row.tags, ["CIV", "F4", "H3", "T7"]);
});
function multi() {
  const f = fixture(
    { children: ["TEST 1111", code] },
    {
      [code]: { rules: [clause(course("TEST 1111"))], terms: ["1278"] },
      options: { count: 2, limit: 4, campuses: { 1272: "MNS", 1278: "COL" } },
    },
  );
  f.tree.program.campuses = ["COL", "MNS"];
  const other = structuredClone(f.catalog);
  other.campus = "MNS";
  other.offerings = other.offerings
    .filter((r) => r.code === "TEST 1111")
    .map((r) => ({ ...r, campus: "MNS", credits: 4, min: 4, max: 4 }));
  f.catalogs = [other];
  f.plan.schedule.campuses = { Spring2027: "MNS" };
  return f;
}
test("one route can use distinct campus catalogs and persist the exact term scope", () => {
  const f = multi(),
    result = solveReference(f);
  assert.deepEqual(
    result.picks.map((p) => [p.term, p.code, p.credits]),
    [
      ["1272", "TEST 1111", 4],
      ["1278", code, 3],
    ],
  );
  let id = 1;
  const plan = applyReferenceSchedule(f, result, () => "generated-" + id++, {
    acknowledge: true,
  });
  assert.deepEqual(plan.schedule.campuses, {
    Spring2027: "MNS",
    Autumn2027: "COL",
  });
  assert.deepEqual(
    plan.semesters.flatMap((s) =>
      s.courses.map((c) => c.catalogPlacement?.campus),
    ),
    ["MNS", "COL"],
  );
  f.catalogs[0].publication = "stale";
  assert.throws(
    () => applyReferenceSchedule(f, result, () => "bad"),
    /stale|mismatch/,
  );
  assert.throws(() => prepareStudy(f), /mismatch/);
});
test("registered credits are locked exactly once through a campus change", () => {
  const f = multi();
  record(f, "TEST 1111", "planned", "Spring2027", null, {
    userStatus: "registered",
  });
  const r = solveReference(f);
  assert.equal(r.terms[0].locked, 4);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    [code],
  );
  assert.equal(
    r.gaps.some((g) => g.kind === "unknown_load"),
    false,
  );
});
test("a planned unsuffixed family can reserve a conditional future slot without minting earned credit or changing a draft", () => {
  const f = fixture(
    {
      children: [
        {
          options: ["STAT 1430.01", "STAT 1430.02", "STAT 2450.01"],
          title: "STAT 1430 Statistics",
        },
        code,
      ],
    },
    {
      "STAT 1430.01": { credits: 4 },
      "STAT 1430.02": { credits: 4 },
      terms: ["1268", "1272"],
      options: { forecast: true, count: 3, limit: 6 },
    },
  );
  record(f, "STAT 1430", "planned", "Autumn2027", null);
  const before = structuredClone(f);
  const result = solveReference(f);
  assert.equal(result.terms[1].locked, 4);
  assert.equal(result.terms[1].knownCredits, 0);
  assert.equal(result.terms[1].blocked, false);
  assert.equal(
    result.matches.some((m) => m.code.startsWith("STAT")),
    false,
  );
  assert.equal(
    result.picks.some((p) => p.code.startsWith("STAT")),
    false,
  );
  assert.deepEqual(result.reservations[0].alternatives, [
    "STAT 1430.01",
    "STAT 1430.02",
  ]);
  assert.deepEqual(f, before);
  f.catalog.offerings.find(
    (r) => r.term === "1268" && r.code === "STAT 1430.02",
  ).min = 1;
  assert.equal(solveReference(f).terms[1].blocked, true);
});

test("optional regional sections are chosen only on opt-in and retain their own campus evidence", async () => {
  const f = multi();
  const other = f.catalogs[0];
  const section = f.catalog.offerings.find((r) => r.code === code);
  other.offerings.push({ ...section, campus: "MNS" });
  f.catalog.offerings = f.catalog.offerings.filter((r) => r.code !== code);
  assert.ok(!solveReference(f).picks.some((p) => p.code === code));
  f.options.regional = ["MNS"];
  f.options.regionalFrom = "1278";
  const result = solveReference(f);
  assert.equal(result.picks.find((p) => p.code === code)?.campus, "MNS");
  let id = 0;
  const plan = applyReferenceSchedule(f, result, () => "multi-" + ++id, {
    acknowledge: true,
  });
  const { placedCatalogEvidence, setSemesterCampus } =
    await import("../../src/lib/planning/schedule.ts");
  assert.equal(plan.schedule.campuses.Autumn2027, "COL");
  const [planned] = [...placedCatalogEvidence(plan).values()].filter(
    (p) => p.term === "Autumn2027",
  );
  assert.equal(planned.campus, "MNS");
  assert.equal(planned.homeCampus, "COL");
  assert.equal(
    placedCatalogEvidence(setSemesterCampus(plan, "Autumn2027", "LMA")).size,
    1,
  );
  assert.throws(
    () =>
      applyReferenceSchedule(
        f,
        {
          ...result,
          picks: result.picks.map((p) => ({ ...p, campus: "COL" })),
        },
        () => "bad",
      ),
    /invalid/,
  );
});
test("same-term candidates prefer the home campus and cannot import credits from a different campus", () => {
  const f = multi();
  f.options.campuses["1272"] = "COL";
  f.plan.schedule.campuses.Spring2027 = "COL";
  f.options.regional = ["MNS"];
  f.options.regionalFrom = "1272";
  const p = solveReference(f).picks.find((p) => p.code === "TEST 1111");
  assert.equal(p.campus, "COL");
  assert.equal(p.credits, 3);
});
