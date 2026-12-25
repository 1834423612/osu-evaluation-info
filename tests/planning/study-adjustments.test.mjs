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
