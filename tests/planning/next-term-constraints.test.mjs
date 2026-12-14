import { assignRequirement } from "../../src/lib/planning/groups.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture } from "./next-term-fixture.mjs";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import {
  recommendCourses,
  applyRecommendationBundle,
} from "../../src/lib/planning/recommendation.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";

const A = "CSE 1223",
  B = "CSE 2123",
  M = "MATH 1151";
const clause = (kind, code = A) => ({
  kind,
  expression: { op: "course", code },
  mentions: [code],
  text: kind + " " + code,
  parse: "structured",
});
const read = (f) => recommendCourses(f.plan, f.options);
const keys = (f) => read(f).bundle.map((c) => c.key);
function lock(f, rules = []) {
  f.plan = addPlanningCourse(
    f.plan,
    { subject: "CSE", number: "2123", credits: 17 },
    "Spring2027",
    randomUUID,
  );
  const row = { ...f.catalog.offerings[1], code: B, rules };
  f.catalog.offerings.push(row);
  f.options.preferredSubjects = ["CSE"];
  return row;
}
function prior(f, status = "completed", credits = 3) {
  const semester = structuredClone(f.plan.semesters.at(-1));
  semester.term = "Autumn2026";
  Object.assign(semester.courses[0], {
    id: randomUUID(),
    subject: "STAT",
    number: "1000",
    status,
    credits,
  });
  f.plan.semesters.push(semester);
}

test("a strict prerequisite cannot be added beside an already scheduled course", () => {
  const f = fixture();
  lock(f, [clause("prerequisite")]);
  assert.equal(
    solveReference({
      ...f,
      options: {
        start: "1272",
        count: 1,
        summer: false,
        forecast: false,
        limit: 6,
        heavyLimit: 2,
        sensitive: [],
      },
    }).blockedByExisting,
    true,
  );
  assert.deepEqual(keys(f), []);
  assert.equal(read(f).blockedByExisting, true);
  assert.equal(read(f).existingCredits, 3);
});
test("corequisites work in both directions and may need the whole combination", () => {
  for (const kind of ["concurrent", "prerequisite_or_concurrent"]) {
    const f = fixture();
    lock(f, [clause(kind)]);
    f.catalog.offerings[1].rules = [clause(kind, B)];
    assert.deepEqual(keys(f), [A]);
    assert.deepEqual(
      read(f).candidates.map((c) => c.key),
      [A],
    );
    f.options.maxCredits = 5;
    assert.deepEqual(keys(f), []);
  }
  const f = fixture();
  f.catalog.offerings[1].rules = [clause("concurrent", M)];
  f.catalog.offerings[0].rules = [clause("concurrent", A)];
  assert.deepEqual(keys(f).sort(), [A, M]);
  assert.ok(read(f).candidates.every((c) => c.combinedOnly));
});
test("exclusions, unverifiable locks, existing load and quantitative limits are mandatory", () => {
  const f = fixture();
  const row = lock(f, [clause("exclusion")]);
  assert.deepEqual(keys(f), [M]);
  row.rules = [];
  f.catalog.offerings[1].rules = [clause("exclusion", B)];
  assert.deepEqual(keys(f), [M]);
  row.verifiedRules = false;
  assert.deepEqual(keys(f), []);
  row.verifiedRules = true;
  f.options.quantitativeSubjects = ["CSE", "MATH"];
  f.options.maxQuantitative = 1;
  assert.deepEqual(keys(f), []);
  row.credits = null;
  assert.equal(read(f).unresolvedExisting, 1);
  assert.deepEqual(keys(f), []);
});
test("a queued course with unverified admission evidence identifies the exact blocking rule", () => {
  const f = fixture();
  const text = "Prereq: Permission of the instructor or department.";
  const row = lock(f, [
    {
      kind: "prerequisite",
      text,
      mentions: [],
      expression: { op: "permission" },
      parse: "conditional_expression",
    },
  ]);
  const result = read(f);
  assert.equal(result.blockedByExisting, true);
  assert.deepEqual(result.bundle, []);
  assert.equal(result.conflict?.kind, "review");
  assert.equal(result.conflict?.code, B);
  assert.equal(result.conflict?.detail, text);
  row.rules = [];
  assert.ok(read(f).bundle.length);
  row.verifiedRules = false;
  assert.equal(read(f).conflict?.kind, "missing");
});
test("standing and prerequisite timing use only earlier terms", () => {
  const f = fixture();
  const row = lock(f, [
    {
      kind: "prerequisite",
      expression: { op: "standing" },
      text: "Prereq: Soph standing.",
    },
  ]);
  prior(f, "completed", 27);
  assert.deepEqual(keys(f), []);
  f.plan.semesters.at(-1).courses[0].credits = 30;
  assert.ok(keys(f).length);
  row.rules = [clause("prerequisite", "STAT 1000")];
  assert.ok(keys(f).length);
  f.plan.semesters.at(-1).courses[0].status = "in-progress";
  assert.equal(read(f).bundle[0].eligibility, "conditional");
  f.plan.semesters.at(-1).term = "Autumn2027";
  assert.deepEqual(keys(f), []);
});
test("save revalidates current plan, catalog, combination and exact load", () => {
  const f = fixture();
  const picks = read(f).bundle;
  const save = (items) =>
    applyRecommendationBundle(
      f.plan,
      items,
      "Spring2027",
      randomUUID,
      f.options,
    );
  assert.ok(save(picks).semesters.length);
  assert.throws(() => save([{ ...picks[0], credits: 0 }]));
  f.catalog.offerings[1].rules = [clause("concurrent", M)];
  assert.throws(() => save([picks[1]]));
  f.catalog.offerings[1].rules = [];
  lock(f, [clause("prerequisite")]);
  assert.throws(() => save(picks));
  assert.throws(() => save([picks[1]]));
  assert.throws(() =>
    applyRecommendationBundle(f.plan, picks, "Spring2027", randomUUID),
  );
});

import {
  fixture as groupFixture,
  rule,
  record,
} from "./reference-fixtures.mjs";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";

test("parent k-of-n, named choices and simultaneous credit floors retain confirmed progress", () => {
  for (const [n, credits, hasA, expected] of [
    [1, 3, false, 1],
    [1, 6, false, 2],
    [2, 3, true, 1],
    [2, 9, true, 2],
    [1, 3, true, 0],
  ]) {
    const f = groupFixture({
      children: [A, B, M],
      rules: [rule("anyxof", n), rule("minxunits", credits, "credits")],
    });
    f.plan = projectReference(f.plan, f.tree);
    f.options = {
      ...fixture().options,
      programId: f.plan.programs[0].id,
      source: { tree: f.tree, catalog: f.catalog },
      maxCredits: 15,
    };
    if (hasA) {
      record(f, A, "completed", "Autumn2026");
      f.plan.allocations.push({
        requirementId: f.plan.requirements[1].id,
        courseId: "course-1",
        confirmed: true,
      });
    }
    assert.equal(
      keys(f).length,
      expected,
      JSON.stringify({ n, credits, hasA, keys: keys(f) }),
    );
  }
});

test("manual planning cannot bypass a locked prerequisite or unknown evidence", () => {
  const f = fixture();
  lock(f);
  const planned = addPlanningCourse(
    f.plan,
    { subject: "CSE", number: "1223" },
    "Autumn2027",
    randomUUID,
  );
  f.plan = planned;
  f.options = {
    ...f.options,
    programId: "",
    source: undefined,
    manualCatalog: {
      campus: "MNS",
      subjects: [{ code: "CSE", title: "Computer Science" }],
    },
    catalogCredits: {
      [A]: { min: 3, max: 3, description: "Introduction." },
      [B]: { min: 3, max: 3, description: "Prereq: CSE 1223." },
    },
  };
  assert.deepEqual(keys(f), []);
  const row = f.options.catalogCredits[B];
  row.description = "Programming.";
  const picks = read(f).bundle;
  assert.deepEqual(keys(f), [A]);
  row.description = "Prereq: Junior standing.";
  assert.deepEqual(keys(f), []);
  assert.throws(() =>
    applyRecommendationBundle(
      f.plan,
      picks,
      "Spring2027",
      randomUUID,
      f.options,
    ),
  );
  delete row.description;
  assert.deepEqual(keys(f), []);
});

test("earlier planned courses are not completed evidence and do not disable unrelated additions", () => {
  for (const assigned of [false, true]) {
    const f = fixture();
    f.catalog.offerings.push({ ...f.catalog.offerings[1], term: "1268" });
    f.plan.schedule.campuses.Autumn2026 = "MNS";
    const code = { subject: "CSE", number: "1223" };
    f.plan = assigned
      ? assignRequirement(
          f.plan,
          f.plan.requirements[2].id,
          code,
          "Autumn2026",
          3,
          randomUUID,
          "MNS",
        )
      : addPlanningCourse(f.plan, code, "Autumn2026", randomUUID);
    assert.deepEqual(
      keys(f),
      [M],
      assigned ? "explicit allocation" : "unassigned",
    );
    assert.deepEqual(
      read(f).candidates.map((c) => c.key),
      [M],
    );
    assert.doesNotThrow(() =>
      applyRecommendationBundle(
        f.plan,
        read(f).bundle,
        "Spring2027",
        randomUUID,
        f.options,
      ),
    );
    f.catalog.offerings[0].rules = [clause("prerequisite")];
    assert.deepEqual(keys(f), []);
  }
});
