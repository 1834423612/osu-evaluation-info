import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture, record, clause } from "./reference-fixtures.mjs";
import {
  prepareStudy,
  recordedHours,
} from "../../src/lib/planning/reference-profile.ts";
import { units } from "../../src/lib/planning/reference-optimizer.ts";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import {
  recommendCourses,
  applyRecommendationBundle,
} from "../../src/lib/planning/recommendation.ts";

const A = "CSE 1223",
  B = "CSE 2221",
  C = "ART 1100";
function gate(term = "1278") {
  const f = fixture(B, {
    [B]: {
      terms: [term],
      rules: [
        clause({ op: "standing" }, "prerequisite", {
          text: "Prereq: Soph standing.",
        }),
      ],
    },
    options: { count: 3 },
  });
  f.catalog.offerings.push(...fixture(A).catalog.offerings);
  return f;
}
function single(f) {
  f.plan = projectReference(f.plan, f.tree);
  const options = {
    programId: f.plan.programs[0].id,
    currentTerm: "Autumn2026",
    targetTerm: "Spring2027",
    source: { tree: f.tree, catalog: f.catalog },
    sampleYear: 1,
    maxCredits: 8,
    quantitativeSubjects: [],
    maxQuantitative: 2,
  };
  return { options, ...recommendCourses(f.plan, options) };
}
function blocked(f) {
  const result = solveReference(f);
  assert.ok(result.gaps.some((g) => g.kind === "standing" && g.title === B));
  assert.equal(result.picks.length, 0);
  assert.throws(() =>
    applyReferenceSchedule(f, result, randomUUID, { acknowledge: true }),
  );
}

test("conflicting completed reports use the same conservative standing for both planners and on apply", () => {
  for (const values of [
    [4, 3],
    [3, 4],
    [4, null],
    [null, 4],
  ]) {
    const f = gate("1272");
    record(f, C, "completed", "Autumn2026", 26);
    for (const hours of values) record(f, A, "completed", "Autumn2026", hours);
    assert.equal(
      recordedHours(f.plan, "1272"),
      values.includes(null) ? 26 : 29,
    );
    blocked(f);
    assert.deepEqual(single(f).bundle, []);
  }
  const f = gate("1272");
  record(f, C, "completed", "Autumn2026", 26);
  record(f, A, "completed", "Autumn2026", 4);
  const { options, bundle } = single(f);
  assert.deepEqual(
    bundle.map((c) => c.key),
    [B],
  );
  record(f, A, "completed", "Autumn2026", 3);
  assert.throws(() =>
    applyRecommendationBundle(
      f.plan,
      bundle,
      "Spring2027",
      randomUUID,
      options,
    ),
  );
});

test("completed transfer and test credit count once, independent of report order and private status", () => {
  const f = gate();
  record(f, A, "completed", null, 4);
  f.plan.semesters.at(-1).creditOrigin = "transfer";
  record(f, A, "completed", null, 3);
  f.plan.semesters.at(-1).creditOrigin = "exam";
  record(f, A, "completed", "Autumn2026", 2, { userStatus: "withdrawn-w" });
  record(f, A, "completed", "Autumn2027", 1, { repeated: true });
  record(f, C, "in-progress", "Autumn2026", 6);
  assert.equal(recordedHours(f.plan, "1272"), 3);
  f.plan.semesters.reverse();
  assert.equal(recordedHours(f.plan, "1272"), 3);
});

test("a repeat still consumes the full load but earns no second standing credit, even after confirming a prior total", () => {
  for (const status of ["planned", "in-progress", "completed"]) {
    const f = gate();
    record(f, C, "completed", "Autumn2026", 24);
    record(f, A, "completed", "Autumn2026", 3);
    record(f, A, status, "Spring2027", 3, { repeated: true });
    const { base } = prepareStudy(f);
    assert.equal(base[0].amount, units(3));
    assert.equal(base[0].unverified, units(3));
    blocked(f);
    f.options.priorCredits = 29;
    blocked(f);
    f.options.priorCredits = 30;
    assert.equal(solveReference(f).picks[0].code, B);
  }
});
test("two future attempts earn at most one forecast credit in chronological order, a failed attempt earns none", () => {
  for (const reverse of [true, false]) {
    const f = gate("1282");
    record(f, C, "completed", "Autumn2026", 24);
    record(f, A, "failed", "Autumn2026", 3);
    record(f, A, "planned", "Spring2027", 3, { repeated: true });
    record(f, A, "planned", "Autumn2027", 3, { repeated: true });
    if (reverse) f.plan.semesters.reverse();
    const { base } = prepareStudy(f);
    assert.equal(base[0].amount, units(3));
    assert.equal(base[0].unverified ?? 0, 0);
    assert.equal(base[1].amount, units(3));
    assert.equal(base[1].unverified, units(3));
    blocked(f);
    f.options.priorCredits = 27;
    assert.equal(solveReference(f).picks[0].code, B);
  }
});

test("a conflicting enrollment or repeated completed report cannot unlock an already locked later course", () => {
  for (const status of ["completed", "in-progress"]) {
    for (const values of [
      [3, 2.5],
      [2.5, 3],
    ]) {
      const f = gate();
      record(f, C, "completed", "Autumn2026", 27);
      for (const credits of values) record(f, A, status, "Spring2027", credits);
      record(f, B, "planned", "Autumn2027", 3);
      const result = solveReference(f);
      assert.equal(result.blockedByExisting, true);
      assert.ok(
        result.gaps.some((g) => g.kind === "standing" && g.title === B),
      );
    }
  }
});

test("an earlier confirmed fractional load counts once without allowing an unearned amount to be filled by the catalog", () => {
  for (const credits of [null, 2.5]) {
    const f = gate();
    record(f, C, "completed", "Autumn2026", 27.5);
    record(f, A, "in-progress", "Spring2027", credits);
    for (const row of f.catalog.offerings)
      if (row.code === A)
        Object.assign(row, { credits: 2.5, min: 2.5, max: 2.5 });
    const { base } = prepareStudy(f);
    assert.equal(base[0].amount, units(2.5));
    if (credits === null) blocked(f);
    else assert.equal(solveReference(f).picks[0].code, B);
  }
});
