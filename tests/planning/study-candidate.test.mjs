import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record } from "./reference-fixtures.mjs";
import {
  applyReferenceSchedule,
  solveReference,
  studyProblems,
  placementWidth,
} from "../../src/lib/planning/reference-solver.ts";
import {
  distributionCost,
  units,
} from "../../src/lib/planning/reference-optimizer.ts";
import { planSchema, serializePlan } from "../../src/lib/planning/model.ts";
const away = "VISIT 1100";
const local = "LOCAL 1100";
const other = "LOCAL 1101";
function visit(count = 0) {
  const opts = Array.from({ length: count }, (_, i) => "LOCAL " + (1100 + i));
  const f = fixture(
    { children: [away, count ? { options: opts } : local] },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      ...Object.fromEntries(
        (count ? opts : [local]).map((code, i) => [
          code,
          {
            credits: 4,
            terms: !count
              ? ["1268", "1272"]
              : i === count - 1
                ? ["1272"]
                : ["1268"],
          },
        ]),
      ),
      options: {
        start: "1278",
        count: 3,
        forecast: true,
        limit: 18,
        campuses: { 1288: "COL" },
        degree: {
          entry: "1268",
          graduation: "1288",
          education: "legacy",
          admission: "pending",
          complete: false,
        },
        adjustments: [
          {
            kind: "place",
            code: away,
            term: "1282",
            campus: "COL",
            from: "1288",
          },
        ],
      },
    },
  );
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings
        .filter((c) => c.code === away)
        .map((o) => ({ ...o, campus: "COL" })),
    },
  ];
  f.catalog.offerings = f.catalog.offerings.filter((c) => c.code !== away);
  f.plan.schedule.campuses = {
    Autumn2026: "MNS",
    Spring2027: "MNS",
    Autumn2027: "MNS",
    Spring2028: "MNS",
  };
  record(f, "PAST 1100", "completed", "Autumn2026", 15);
  record(f, "PAST 1101", "completed", "Spring2027", 15);
  return f;
}
for (const n of [0, 2, 13]) {
  test(
    "B02 | reject the balanced but ineligible visit before selecting " +
      (n || "same") +
      " route",
    () => {
      const f = visit(n);
      const before = structuredClone(f);
      const p = solveReference(f);
      assert.deepEqual(f, before);
      assert.ok(
        !p.blockedByExisting,
        JSON.stringify([p.gaps, p.picks.map((q) => [q.code, q.term])]),
      );
      assert.equal(p.picks.find((q) => q.code === away)?.term, "1282");
      assert.equal(p.picks.find((q) => q.code !== away)?.term, "1282");
      if (n === 2) assert.ok(p.picks.some((q) => q.code === other));
      assert.ok(p.witness?.route);
      assert.ok(p.search.finalized >= 2);
      if (n === 13) {
        assert.equal(p.search.width, 48);
        const shallow = solveReference(f, { maxWidth: 12 });
        assert.notEqual(shallow.report.result, "infeasible");
        assert.ok(shallow.report.limitedBy.includes("route"));
      }
      let id = 0;
      const save = (r) =>
        applyReferenceSchedule(f, r, () => "sample-" + ++id, {
          drafts: true,
          acknowledge: true,
        });
      const copy = JSON.parse(JSON.stringify(p));
      const saved = planSchema.parse(JSON.parse(serializePlan(save(copy))));
      const again = solveReference({ ...f, plan: saved });
      assert.ok(!again.blockedByExisting);
      assert.equal(again.picks.length, 0);
      copy.witness.route += "tampered";
      assert.throws(() => save(copy), /invalid_placement/);
    },
  );
}
test("B02 | hit the explicit credit floor before minimizing load", () => {
  const f = fixture(
    { options: [local, other] },
    {
      [local]: { credits: 2 },
      [other]: { credits: 4 },
      options: {
        count: 1,
        degree: {
          entry: "1268",
          graduation: "1272",
          education: "legacy",
          admission: "pending",
          complete: false,
          target: 4,
        },
      },
    },
  );
  Object.assign(f.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
  });
  const p = solveReference(f);
  assert.equal(p.budget.remaining, 0);
  assert.equal(p.picks[0].code, other);
  assert.ok(p.search.rankVector.length);
});
test("B02 | unchanged distribution curve and allocation boundaries", () => {
  const values = [11.5, 12, 15, 15.5, 16, 17, 18];
  assert.deepEqual(
    values.map((n) => distributionCost([{ amount: units(n), effort: 0 }])),
    values.map((n) => (n * 10) ** 2),
  );
  assert.deepEqual(
    [7, 8, 17, 18, 54, 55, 84, 85, 180].map(placementWidth),
    [4096, 128, 128, 48, 48, 20, 20, 8, 8],
  );
  assert.equal(studyProblems(visit(13)).choices.length, 12);
});
test("B02 | shortlist exhaustion and an unavailable thirteenth route are never proofs", () => {
  const one = solveReference(visit(), { perRoute: 1 });
  assert.ok(one.blockedByExisting);
  assert.ok(one.report.limitedBy.includes("candidate"));
  assert.equal(one.report.optimal, false);
  for (const n of [12, 13, 48, 49]) {
    const p = solveReference(visit(n));
    if (n > 48) assert.ok(p.report.limitedBy.includes("route"));
    else assert.ok(!p.blockedByExisting);
    assert.notEqual(p.report.result, "infeasible");
  }
});
test("B02 | published evidence beats forecast for equal coverage and scope", () => {
  const f = fixture(
    { options: [local, other] },
    {
      terms: ["1268", "1272"],
      [local]: { terms: ["1268"] },
      [other]: { terms: ["1272"] },
      options: { count: 2, forecast: true },
    },
  );
  const p = solveReference(f);
  assert.equal(p.picks[0].code, other);
  assert.equal(p.picks[0].credits, 3);
});
test("B02 | malformed proof, inconsistent forecast and credit claim cannot be replayed", () => {
  const f = visit();
  Object.assign(f.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
  });
  const p = solveReference(f);
  for (const change of [
    (x) => x.witness.width++,
    (x) => x.witness.version++,
    (x) => (x.witness.policy = "old"),
    (x) => (x.picks[0].estimatedHours = 1),
    (x) => x.budget.projected++,
  ]) {
    const copy = structuredClone(p);
    change(copy);
    assert.throws(
      () =>
        applyReferenceSchedule(f, copy, () => crypto.randomUUID(), {
          acknowledge: true,
          drafts: true,
        }),
      /invalid_placement/,
    );
  }
});
test("A10 | an explicit credit preference never overrides a hard limit or moves a locked 16", () => {
  for (const n of [14, 15, 18]) {
    const f = fixture(
      { children: [local, other] },
      { [local]: { credits: 16 }, options: { limit: n } },
    );
    record(f, local, "in-progress", "Spring2027", 16);
    const strict = solveReference(f);
    assert.equal(strict.terms[0].blocked, n < 16);
    assert.ok(strict.picks.some((p) => p.code === other));
    const save = () =>
      applyReferenceSchedule(f, strict, () => crypto.randomUUID(), {
        acknowledge: true,
      });
    if (n < 16) assert.throws(save, /invalid_placement/);
    else assert.doesNotThrow(save);
    f.options.limit = 18;
    f.options.preferredLimit = n;
    const p = solveReference(f);
    assert.equal(p.terms[0].blocked, false);
    assert.equal(p.terms[0].locked, 16);
    assert.equal(p.terms[0].abovePreference, Math.max(0, 16 - n));
    assert.ok(p.terms.every((t) => t.load <= 18));
    // Limit only future terms by explicitly changing the start of the window.
    f.options.start = "1278";
    f.options.limit = n;
    f.options.count = 3;
    const later = solveReference(f);
    assert.equal(later.terms[0].term, "1278");
    assert.ok(later.terms.every((t) => t.load <= n && !t.blocked));
  }
});
for (const heavyLimit of [1, 2]) {
  test(`A10 | two locked math courses respect a hard heavy limit of ${heavyLimit} at review and save`, async () => {
    const { assessStudy } =
      await import("../../src/lib/planning/study-assessment.ts");
    const f = fixture(
      { children: ["MATH 1151", "MATH 1152", "CSE 2123"] },
      { options: { limit: 18, heavyLimit } },
    );
    for (const code of ["MATH 1151", "MATH 1152"])
      record(f, code, "in-progress", "Spring2027", 3);
    const p = solveReference(f);
    assert.equal(p.terms[0].heavy, 2);
    assert.equal(p.terms[0].blocked, heavyLimit < 2);
    assert.ok(p.picks.some((x) => x.code === "CSE 2123"));
    const save = () =>
      applyReferenceSchedule(f, p, () => crypto.randomUUID(), {
        acknowledge: true,
      });
    if (heavyLimit < 2) assert.throws(save, /invalid_placement/);
    else assert.doesNotThrow(save);
    assert.equal(assessStudy(f, p).apply === "blocked", heavyLimit < 2);
  });
}
test("B02 | never apply a cancelled or malformed result using a still valid placement", () => {
  const f = fixture({ children: [local] });
  for (const result of [
    "cancelled",
    "invalid_input",
    "infeasible",
    "bad-state",
  ]) {
    const p = solveReference(f);
    p.report.result = result;
    assert.throws(
      () => applyReferenceSchedule(f, p, () => crypto.randomUUID()),
      /invalid_placement/,
    );
  }
});
test("B02 | shortlist has bounded, independently replayable and distinct placements", () => {
  const f = fixture(
    { children: [{ options: [local, other] }] },
    { options: { count: 3 } },
  );
  const pool = [];
  solveReference(f, { collect: (c) => pool.push(c) });
  assert.equal(pool.length, 6);
  assert.equal(new Set(pool.map((p) => p.witness.assignment)).size, 6);
  for (const p of pool)
    assert.doesNotThrow(() =>
      applyReferenceSchedule(f, p, () => crypto.randomUUID()),
    );
});
// The oracle uses raw course rows and arithmetic. It has no dependency on
// the policy evaluator, parser or placement validator under test.
test("B02 | every equal-coverage route is checked against independent exhaustive campus totals", () => {
  for (const homeA of [1.5, 3, 3.5, 5])
    for (const homeB of [2, 3, 4])
      for (const extraCampus of [false, true]) {
        const f = visit(2);
        for (const row of f.catalog.offerings) {
          const cr = row.code === local ? homeA : homeB;
          row.credits = row.min = row.max = cr;
          if (extraCampus && row.code === local) row.term = "1272";
        }
        const allowed = f.catalog.offerings.filter(
          (o) =>
            o.term === "1272" &&
            o.campus === "MNS" &&
            o.credits > 3 &&
            o.credits + 3 <= 18,
        );
        const p = solveReference(f);
        assert.equal(!p.blockedByExisting, !!allowed.length);
        if (allowed.length) {
          const selected = p.picks.find(
            (q) => q.campus === "MNS" && q.term === "1282",
          );
          assert.ok(allowed.some((o) => o.code === selected?.code));
        }
      }
});
test("B03 | explicit equal split may be compared but cannot be applied even after tampering", async () => {
  const f = visit();
  f.options.visitMode = "compare";
  f.options.adjustments.push({
    kind: "place",
    code: local,
    term: "1282",
    campus: "MNS",
    from: "1278",
  });
  for (const r of f.catalog.offerings) r.credits = r.min = r.max = 3;
  const p = solveReference(f);
  assert.equal(p.scenarioOnly, true);
  const { assessStudy } =
    await import("../../src/lib/planning/study-assessment.ts");
  assert.equal(assessStudy(f, p).apply, "scenario_only");
  assert.equal(p.picks.filter((r) => r.term === "1282").length, 2);
  delete p.scenarioOnly;
  assert.throws(
    () =>
      applyReferenceSchedule(f, p, () => "id", {
        acknowledge: true,
        drafts: true,
      }),
    /invalid_placement/,
  );
  f.options.visitMode = "strict";
  assert.throws(
    () => applyReferenceSchedule(f, p, () => "id"),
    /stale_preview/,
  );
});
