import test from "node:test";
import assert from "node:assert/strict";
import { fixture, rule } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import {
  studyPools,
  studyBundles,
  adjustStudy,
} from "../../src/lib/planning/study-adjustments.ts";

const [a, b, c, d] = [
  "ACCTMIS 4610",
  "ACCTMIS 4620",
  "BUSOBA 4331",
  "ACCTMIS 4670",
];
test("a six-hour group of sibling leaves can be rebuilt and checked on copy", async () => {
  const f = fixture({
    children: [a, b, c, d],
    rules: [rule("anyxof", 1), rule("minxunits", 6, "credits")],
  });
  const first = solveReference(f);
  const pool = studyPools(f, first).get(first.picks[0].code);
  assert.deepEqual(
    pool.items.map((item) => item.code).sort(),
    [a, b, c, d].sort(),
  );
  assert.equal(pool.hours, 6);
  assert.equal(studyBundles(pool, "").length, 5);
  const edit = { kind: "pool", path: "0", codes: [c, d] };
  const before = structuredClone(f);
  const next = await adjustStudy(
    f,
    [edit],
    solveReference,
    f.plan,
    "auto",
    first,
  );
  assert.deepEqual(next.preview.picks.map((p) => p.code).sort(), [c, d].sort());
  assert.deepEqual(f, before);
  let id = 0;
  const copy = applyReferenceSchedule(
    next.input,
    next.preview,
    () => "new-" + ++id,
    { acknowledge: true },
  );
  assert.equal(copy.semesters.flatMap((s) => s.courses).length, 2);
  assert.throws(
    () => applyReferenceSchedule(f, next.preview, () => "bad"),
    /stale_preview/,
  );
  for (const codes of [[c], [a, a], ["FAKE 9999", d]]) {
    await assert.rejects(
      adjustStudy(
        f,
        [{ ...edit, codes }],
        solveReference,
        f.plan,
        "auto",
        first,
      ),
    );
  }
});
test("automatic combinations follow a changed catalog and exclude withdrawn options", () => {
  const codes = Array.from({ length: 7 }, (_, i) => "TEST " + (4100 + i));
  const f = fixture({
    options: codes,
    rules: [rule("minxunits", 6, "credits")],
  });
  f.catalog.offerings = f.catalog.offerings.filter((r) => r.code !== codes[2]);
  const p = solveReference(f);
  const pool = studyPools(f, p).get(p.picks[0].code);
  const sets = studyBundles(pool, "");
  assert.equal(sets.length, 14);
  assert.ok(sets.every((set) => !set.some((i) => i.code === codes[2])));
  assert.ok(
    sets.some((set) => set.every((i) => codes.slice(-2).includes(i.code))),
  );
  assert.equal(studyBundles(pool, "4106").length, 5);
});
test("an explicit time choice stays on the selected course, never lifts a campus or load limit", async () => {
  const f = fixture({ children: [a, b] });
  const first = solveReference(f);
  const pin = {
    kind: "place",
    code: a,
    term: "1288",
    campus: "COL",
    from: "1272",
  };
  const job = await adjustStudy(
    f,
    [pin],
    solveReference,
    f.plan,
    "auto",
    first,
  );
  assert.equal(job.preview.picks.find((p) => p.code === a).term, "1288");
  for (const bad of [{ campus: "MNS" }, { term: "1262" }])
    await assert.rejects(
      adjustStudy(
        f,
        [{ ...pin, ...bad }],
        solveReference,
        f.plan,
        "auto",
        first,
      ),
    );
  f.options.limit = 4;
  await assert.rejects(
    adjustStudy(
      f,
      [pin, { ...pin, code: b }],
      solveReference,
      f.plan,
      "auto",
      first,
    ),
  );
});

import * as editing from "../../src/lib/planning/study-adjustments.ts";
import { campusIndex } from "../../src/lib/planning/study-campus.ts";
import { course, clause, record } from "./reference-fixtures.mjs";
const when = { kind: "term", code: a, term: "1282" };
const where = { kind: "campus", code: a, campus: "MNS" };
function regional() {
  const f = fixture({ children: [a, b] }, { options: { regional: ["MNS"] } });
  f.tree.program.campuses.push("MNS");
  f.catalogs = [
    {
      ...f.catalog,
      campus: "MNS",
      offerings: f.catalog.offerings.map((row) => ({ ...row, campus: "MNS" })),
    },
  ];
  return f;
}
test("L01 locks restrict a single dimension without filtering unrelated course candidates", async () => {
  for (const edits of [[when], [where], [when, where], [where, when]]) {
    const f = regional(),
      before = structuredClone(f);
    const input = { ...f, options: { ...f.options, adjustments: edits } };
    const index = campusIndex(input);
    assert.deepEqual(
      index.candidates(a, "1272").map((r) => r.campus),
      edits.includes(when) ? [] : ["MNS"],
    );
    assert.deepEqual(
      index.candidates(a, "1282").map((r) => r.campus),
      edits.includes(where) ? ["MNS"] : ["COL", "MNS"],
    );
    assert.equal(index.candidates(b, "1272").length, 2);
    const trial = await adjustStudy(f, edits, solveReference);
    const pick = trial.preview.picks.find((p) => p.code === a);
    if (edits.includes(when)) assert.equal(pick.term, when.term);
    if (edits.includes(where)) assert.equal(pick.campus, where.campus);
    assert.ok(editing.validatesLocks(trial.input, trial.preview));
    assert.deepEqual(f, before);
  }
});
test("L02 a campus and term compose, contradictory or missing locks reject a fallback", () => {
  const together = editing.updateEdits([when], where);
  assert.deepEqual(together, [
    { kind: "place", code: a, term: "1282", campus: "MNS", from: "1282" },
  ]);
  assert.deepEqual(editing.updateEdits([where], when), together);
  assert.equal(
    editing.updateEdits(together, { ...when, term: "1288" })[0].campus,
    "MNS",
  );
  const f = regional();
  f.options.adjustments = [when, { ...when, term: "1288" }];
  assert.deepEqual(campusIndex(f).candidates(a, "1282"), []);
  const preview = solveReference(f);
  assert.equal(editing.validatesLocks(f, preview), false);
  f.options.adjustments = [where];
  assert.equal(editing.validatesLocks(f, { ...preview, picks: [] }), false);
  f.options.adjustments = [{ kind: "draft", code: b, term: "1282" }];
  assert.ok(editing.validatesLocks(f, { ...preview, picks: [] }));
  assert.deepEqual(
    editing
      .updateEdits(
        [when],
        { kind: "pool", path: "0", codes: [b] },
        { active: [a] },
      )
      .map((e) => e.kind),
    ["term", "pool"],
  );
});
test("L03 failed edits give typed repair options and preserve the legacy study_conflict adapter", async () => {
  const input = regional(),
    base = solveReference(input);
  const live = structuredClone(input);
  const check = (reason) => (err) =>
    err instanceof editing.StudyConflict &&
    err.message === "study_conflict" &&
    err.reason === reason &&
    err.options.length > 0 &&
    err.conflicts.some((row) => row.courses.includes(a));
  const reject = (patch, reason) =>
    assert.rejects(
      adjustStudy(
        input,
        [when],
        (f) => {
          const p = solveReference(f);
          return { ...p, ...patch };
        },
        input.plan,
        "auto",
        base,
      ),
      check(reason),
    );
  await reject({ picks: [] }, "pinned_conflict");
  await reject({ terms: [{ term: "1282", load: 8.5 }] }, "locked_load");
  await reject(
    { gaps: [{ kind: "prior", title: a, path: "0" }] },
    "earlier_prerequisite",
  );
  await reject(
    { gaps: [{ kind: "manual", title: a, path: "0" }] },
    "gap_regression",
  );
  await reject(
    { gaps: [{ kind: "campus", title: a, path: "0" }] },
    "campus_policy",
  );
  await reject({ publication: "other" }, "stale");
  base.budget = { remaining: 0 };
  await reject({ budget: { remaining: 2 } }, "credit_regression");
  delete base.budget;
  base.degree = [{ key: "exam", state: "completed" }];
  await reject({ degree: [] }, "degree_regression");
  assert.deepEqual(input, live);
});
test("L04 an earlier prerequisite cannot share a strict predecessor's only term, and a saved enrollment cannot move", async () => {
  const f = fixture(
    { children: [a, b] },
    { [b]: { terms: ["1282"] }, [a]: { rules: [clause(course(b))] } },
  );
  const before = structuredClone(f);
  await assert.rejects(
    adjustStudy(f, [when], solveReference),
    (e) => e.reason === "earlier_prerequisite",
  );
  assert.deepEqual(f, before);
  record(f, a, "planned", "Autumn2027", 3);
  const locked = structuredClone(f);
  await assert.rejects(
    adjustStudy(f, [when], solveReference),
    /study_conflict/,
  );
  assert.deepEqual(f, locked);
});
test("L05 worker trials run on a copy, discard concurrent changes, and removing all locks restores auto", async () => {
  const f = regional();
  f.options.adjustments = [when];
  const original = structuredClone(f);
  const trial = await adjustStudy(f, [], (run) => {
    assert.ok(!run.options.adjustments?.length);
    run.plan.semesters.push({ term: "Spring2027", courses: [] });
    return solveReference(run);
  });
  assert.ok(trial.preview.picks.length);
  assert.deepEqual(f, original);
  await assert.rejects(
    adjustStudy(f, [where], (run) => {
      f.options.limit++;
      return solveReference(run);
    }),
    (err) => err.reason === "stale",
  );
  assert.equal(f.options.limit, original.options.limit + 1);
});
test("L06 saved placements satisfy only the recorded campus and term and never a failed or undated attempt", () => {
  const f = regional();
  const recorded = {
    kind: "place",
    code: a,
    term: "1282",
    campus: "MNS",
    from: "1272",
  };
  record(f, a, "planned", "Spring2028", 3);
  const empty = { picks: [], gaps: [] };
  const check = (e) =>
    editing.validatesLocks(
      { ...f, options: { ...f.options, adjustments: [e] } },
      empty,
    );
  assert.equal(check(recorded), false);
  f.plan.schedule.campuses = { Spring2028: "MNS" };
  assert.ok(check(recorded));
  assert.ok(check(when));
  assert.ok(check(where));
  assert.equal(check({ ...recorded, campus: "COL" }), false);
  assert.equal(check({ ...recorded, term: "1278" }), false);
  const saved = f.plan.semesters[0];
  saved.courses[0].status = "failed";
  assert.equal(check(when), false);
  saved.courses[0].status = "completed";
  saved.term = null;
  assert.equal(check(where), false);
});
test("L07 confirmed saved assignments keep the same pool lock on reopen, never another path", async () => {
  const f = fixture({ children: [{ options: [a, b] }, { options: [c, d] }] });
  const edit = { kind: "pool", path: "0.000001", codes: [b] };
  const job = await adjustStudy(f, [edit], solveReference);
  let id = 0;
  const plan = applyReferenceSchedule(
    job.input,
    job.preview,
    () => "row-" + ++id,
    { acknowledge: true },
  );
  const opened = { ...job.input, plan };
  const p = solveReference(opened);
  assert.equal(p.picks.length, 0);
  assert.ok(!p.blockedByExisting);
  assert.ok(editing.validatesLocks(opened, p));
  opened.options.adjustments = [{ ...edit, path: "0.000002" }];
  assert.equal(editing.validatesLocks(opened, p), false);
});
test("L08 catalog, tree and options are isolated from a failed adjustment trial", async () => {
  const input = regional();
  const before = structuredClone(input);
  await assert.rejects(
    adjustStudy(input, [when], (run) => {
      run.catalog.offerings.length = 0;
      run.tree.nodes.length = 0;
      run.options.adjustments.length = 0;
      throw Error("stopped");
    }),
    /stopped/,
  );
  assert.equal(input.catalog.offerings.length, before.catalog.offerings.length);
  assert.deepEqual(input, before);
});
