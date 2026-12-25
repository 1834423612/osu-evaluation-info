import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCampusTerm } from "../../src/lib/planning/visit-policy.ts";
const base = {
  term: "1278",
  homeCampus: "MNS",
  career: "UGRD",
  entry: "1268",
  mode: "strict",
  priorEarned: 30,
  priorConditional: 0,
  applyTerm: "1272",
};
const row = (campus, hours, i = 0) => ({
  campus,
  hours,
  code: campus + " " + i,
  state: "published",
});
function check(home, away, opts = {}) {
  return evaluateCampusTerm({ ...base, ...opts }, [
    row("MNS", home),
    ...away.map((a, i) => row("COL", a, i)),
  ]);
}
test("29, 30, projected and same-term credit differ from undated prior credits", () => {
  const a = check(9, [3], { priorEarned: 29, priorCredits: 99 });
  assert.equal(a.remaining, 1);
  assert.equal(a.decision, "block");
  assert.equal(check(9, [3]).decision, "allow");
  assert.equal(check(9, [3], { applyTerm: "1278" }).decision, "block");
  assert.ok(
    check(9, [3], { priorEarned: 16, priorConditional: 16 }).reasons.includes(
      "prior_conditional",
    ),
  );
  assert.equal(check(9, [3], { priorEarned: null }).registration, "unknown");
});
test("two visits and equal shares only in comparison, order independent, decimals exact", () => {
  for (const [h, a, r] of [
    [9, [3, 2], "multiple_visits"],
    [3, [3], "equal_load"],
    [3, [3, 2], "away_majority"],
  ]) {
    assert.equal(check(h, a).decision, "block");
    const d = check(h, a, { mode: "compare" });
    assert.equal(d.productSupport, "simulation_only");
    assert.ok(d.reasons.includes(r));
    assert.equal(d.registration, "needs_approval");
    assert.equal(
      d.byOfferingCampus.COL,
      a.reduce((x, y) => x + y),
    );
    assert.deepEqual(
      d,
      evaluateCampusTerm(
        { ...base, mode: "compare" },
        [row("MNS", h), ...a.map((v, i) => row("COL", v, i))].reverse(),
      ),
    );
  }
  assert.equal(check(4, [3]).decision, "allow");
  assert.ok(check(0.3, [0.1, 0.2]).reasons.includes("equal_load"));
  assert.equal(
    check(9, [null], { mode: "compare" }).byOfferingCampus.COL,
    null,
  );
  assert.ok(!check(0, [null]).reasons.includes("equal_load"));
});
test("same class components count once and posted conflicts survive, online is still COL", () => {
  const c = { ...row("COL", 3), delivery: "async" };
  const d = evaluateCampusTerm(base, [c, c, row("MNS", 9)]);
  assert.equal(d.visitCount, 1);
  assert.equal(d.byOfferingCampus.COL, 3);
  for (const [extra, r] of [
    [{ ...c, hours: 4 }, "evidence_conflict"],
    [{ ...row("LMA", 3), state: "posted" }, "posted_away"],
  ]) {
    const z = evaluateCampusTerm(base, [c, extra, row("MNS", 9)]);
    assert.equal(z.decision, "block");
    assert.ok(z.reasons.includes(r));
  }
  assert.equal(
    evaluateCampusTerm({ ...base, mode: "no_col" }, [c, row("MNS", 9)])
      .decision,
    "block",
  );
  assert.equal(
    evaluateCampusTerm({ ...base, mode: "no_travel" }, [c, row("MNS", 9)])
      .decision,
    "allow",
  );
  assert.equal(check(9, [3], { mode: "no_travel" }).decision, "block");
  assert.equal(check(9, [3], { career: "GRAD" }).registration, "unknown");
  assert.equal(
    check(9, [3], { permission: "denied", mode: "compare" }).decision,
    "block",
  );
  assert.equal(check(9, [3], { entry: "1272" }).decision, "block");
  assert.equal(
    evaluateCampusTerm({ ...base, homeCampus: "COL" }, [
      row("MNS", 9),
      row("LMA", 3),
    ]).visitCount,
    2,
  );
  assert.equal(
    evaluateCampusTerm(base, [{ ...c, state: "withdrawn" }]).visitCount,
    0,
  );
});
import { referenceCampuses } from "../../src/lib/planning/reference-model.ts";
import { record, fixture } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { adjustStudy } from "../../src/lib/planning/study-adjustments.ts";
import { campusDecisions } from "../../src/lib/planning/visit-policy.ts";
import { studyAlternatives } from "../../src/lib/planning/study-alternatives.ts";
import { planSchema } from "../../src/lib/planning/model.ts";
const a = "VISIT 1101",
  b = "VISIT 1102",
  c = "LOCAL 1101";
function build(campus) {
  const f = fixture(
    { children: [a, b, c] },
    {
      campus,
      terms: ["1268", "1272"],
      [c]: { credits: 9 },
      [b]: { credits: 2 },
      options: {
        start: "1278",
        count: 3,
        limit: 18,
        forecast: true,
        campuses: { 1288: "COL" },
        degree: {
          entry: "1268",
          graduation: "1288",
          education: "legacy",
          admission: "pending",
          complete: false,
        },
      },
    },
  );
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings
        .filter((x) => x.code !== c)
        .map((x) => ({ ...x, campus: "COL" })),
    },
  ];
  f.catalog.offerings = f.catalog.offerings.filter((x) => x.code === c);
  f.plan.schedule.campuses = {
    Autumn2026: campus,
    Spring2027: campus,
    Autumn2027: campus,
    Spring2028: campus,
  };
  record(f, "PAST 1100", "completed", "Autumn2026", 15);
  record(f, "PAST 1101", "completed", "Spring2027", 15);
  const pins = [a, c, b].map((code) => ({
    kind: "place",
    campus: code === c ? campus : "COL",
    code,
    from: "1288",
    term: "1282",
  }));
  return { f, pins };
}
for (const home of referenceCampuses.filter((x) => x !== "COL"))
  test(
    "A05/A06 | " +
      home +
      " aggregate, manual comparison, locked replay, no blanket exception",
    async () => {
      const { f, pins } = build(home);
      const { preview: p, input } = await adjustStudy(
        f,
        pins.slice(0, 2),
        solveReference,
      );
      assert.equal(p.blockedByExisting, undefined);
      assert.equal(p.picks.find((x) => x.code === b).term, "1288");
      let i = 0;
      const saved = applyReferenceSchedule(input, p, () => "s" + ++i, {
        drafts: true,
        acknowledge: true,
      });
      const reopened = {
        ...f,
        plan: planSchema.parse(JSON.parse(JSON.stringify(saved))),
      };
      assert.notEqual(solveReference(reopened).blockedByExisting, true);
      const original = JSON.stringify(f.plan);
      await assert.rejects(
        adjustStudy(f, pins, solveReference),
        (err) =>
          err.message === "study_conflict" &&
          err.reasons?.includes("multiple_visits"),
      );
      f.options.visitMode = "compare";
      assert.ok(
        studyAlternatives(f, p, {}).some(
          (x) => x.code === b && x.term === "1282" && x.campus === "COL",
        ),
      );
      const job = await adjustStudy(f, pins, solveReference);
      assert.equal(job.preview.scenarioOnly, true);
      const d = campusDecisions(job.input, job.preview).find(
        (x) => x.term === "1282",
      );
      assert.equal(d.byOfferingCampus.COL, 5);
      assert.equal(d.byOfferingCampus[home], 9);
      assert.throws(
        () =>
          applyReferenceSchedule(job.input, job.preview, () => "id", {
            acknowledge: true,
            drafts: true,
          }),
        /invalid_placement/,
      );
      for (const mode of ["no_col", "no_travel"]) {
        f.options.visitMode = mode;
        await assert.rejects(
          adjustStudy(f, pins.slice(0, 2), solveReference),
          /study_conflict/,
        );
        assert.ok(
          !studyAlternatives(f, p, {}).some(
            (x) => x.term < "1288" && x.campus === "COL",
          ),
        );
      }
      assert.equal(JSON.stringify(f.plan), original);
    },
  );
test("GPA and scoped policy do not become waivers", () => {
  assert.equal(check(9, [3], { gpa: 1.99 }).decision, "block");
  assert.equal(check(9, [3], { gpa: 2 }).decision, "allow");
  const p = {
    version: "1",
    home: "MNS",
    career: "UGRD",
    from: "1272",
    through: "1278",
    approval: "advisor",
    threshold: 30,
  };
  for (const override of [
    { through: "1272" },
    { home: "LMA" },
    { career: "GRAD" },
    { version: "" },
  ])
    assert.equal(
      evaluateCampusTerm(base, [row("MNS", 9), row("COL", 3)], {
        ...p,
        ...override,
      }).registration,
      "unknown",
    );
  assert.equal(
    evaluateCampusTerm(
      { ...base, gpa: 3, afterHighSchool: true, permission: "confirmed" },
      [row("MNS", 9), row("COL", 3)],
      p,
    ).registration,
    "met",
  );
});
