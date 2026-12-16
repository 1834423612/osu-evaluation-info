import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course, rule } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { placeCourse } from "../../src/lib/planning/schedule.ts";

const testInput = () => {
  const input = fixture(
    { children: ["TEST 1210", "TEST 2210", "TEST 3210"] },
    {
      terms: ["1272", "1278"],
      "TEST 2210": { rules: [clause(course("TEST 1210"))] },
      "TEST 3210": { rules: [clause(course("TEST 2210"))] },
    },
  );
  Object.assign(input.tree.program, {
    degree: "Bachelor of Science",
    college: "Example",
    category: "major",
  });
  Object.assign(input.options, {
    forecast: true,
    count: 3,
    degree: {
      entry: "1272",
      graduation: "1282",
      education: "auto",
      admission: "admitted",
    },
  });
  return input;
};
const apply = (f, r, opt = {}) => {
  let id = 0;
  return applyReferenceSchedule(f, r, () => "p" + ++id, {
    acknowledge: true,
    ...opt,
  });
};
test("saving three terms as a roadmap requires a deliberate choice. Future courses carry no official placement or credits", () => {
  const f = testInput(),
    r = solveReference(f),
    before = structuredClone(f.plan);
  assert.equal(r.picks.filter((p) => p.credits === null).length, 1);
  assert.equal(apply(f, r).semesters.flatMap((s) => s.courses).length, 2);
  const plan = apply(f, r, { drafts: true });
  const records = plan.semesters.flatMap((s) => s.courses);
  assert.equal(records.length, 3);
  const c = records.find((c) => c.number === "3210");
  assert.equal(c.status, "planned");
  assert.equal(c.catalogPlacement, undefined);
  assert.equal(c.credits, null);
  assert.equal(c.studySuggestion.kind, "season");
  assert.equal(c.studySuggestion.term, "Spring2028");
  assert.ok(plan.allocations.every((a) => a.courseId !== c.id));
  assert.deepEqual(f.plan, before);
  const moved = placeCourse(plan, c.id, "Autumn2028");
  assert.equal(
    moved.semesters.flatMap((s) => s.courses).find((row) => row.id === c.id)
      .studySuggestion,
    undefined,
  );
});
test("the replay rejects a changed estimate, missing acknowledgement and a fabricated future campus", () => {
  const f = testInput(),
    r = solveReference(f);
  assert.throws(
    () => apply(f, r, { drafts: true, acknowledge: false }),
    /confirm_conditions/,
  );
  for (const partial of [
    { estimatedHours: 55 },
    { campus: "LMA" },
    { observedTerm: "1278" },
    { term: "1272" },
  ]) {
    const modified = structuredClone(r);
    Object.assign(
      modified.picks.find((p) => !p.credits),
      partial,
    );
    assert.throws(
      () => apply(f, modified, { drafts: true }),
      /invalid_placement/,
    );
  }
});
test("a provisional group and its successor cannot enter a published-only save without their unsupported prerequisite", () => {
  const f = fixture(
    {
      children: [
        {
          title: "Pool",
          rules: [
            rule("xfromcourseset", 1, "courses", {
              wording: "Take one course:\nTEST 1221",
            }),
          ],
        },
        "TEST 2210",
        "TEST 1301",
      ],
    },
    { "TEST 2210": { rules: [clause(course("TEST 1221"))] } },
  );
  f.catalog.offerings.push(...fixture("TEST 1221").catalog.offerings);
  f.options.degree = {
    entry: "1272",
    graduation: "1288",
    admission: "admitted",
    education: "auto",
  };
  const r = solveReference(f);
  assert.ok(r.picks.find((c) => c.code === "TEST 2210").conditional);
  const plain = apply(f, r);
  assert.equal(plain.semesters.flatMap((s) => s.courses).length, 1);
  const all = apply(f, r, { drafts: true });
  assert.equal(all.semesters.flatMap((s) => s.courses).length, 3);
  assert.equal(all.allocations.length, 1);
});
