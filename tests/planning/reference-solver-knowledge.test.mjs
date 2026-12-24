import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";

const a = "TEST 1001",
  b = "TEST 1002";
const release = "a".repeat(64);
function input(campus = "COL") {
  const f = fixture(
    { children: [a, b] },
    { campus, options: { limit: 3, count: 2 } },
  );
  f.tree.program.campuses = [campus];
  const baseline = solveReference(f);
  const [early, late] = baseline.picks.map((p) => p.code);
  const scope = {
    program: f.tree.program.code,
    version: String(f.tree.version.id),
    career: "UGRD",
    campus,
    track: "all",
    population: "all",
    requirementTerm: "AU2022",
  };
  const hints = {
    referenceEdition: f.tree.edition,
    catalogPublication: f.catalog.publication,
    knowledgeRelease: release,
    term: "SP2027",
    scope,
    items: [
      {
        kind: "example_sequence",
        course: late,
        before: early,
        claim: "b".repeat(64),
        source: "https://example.osu.edu/sequence",
        status: "approved",
        from: "SP2027",
        untilExclusive: "AU2028",
      },
    ],
  };
  f.sequence = { enabled: true, release, hints };
  return { f, baseline, hints, early, late };
}
const order = (preview) => preview.picks.map((p) => p.code);
test("K09 campus-specific timing hints never carry over between sites", () => {
  const campuses = ["COL", "LMA", "MNS", "MRN", "NWK", "WST"];
  for (const site of campuses) {
    const { f, hints, late, early, baseline } = input(site);
    const applied = solveReference(f);
    assert.deepEqual(order(applied), [late, early]);
    assert.ok(applied.picks.every((p) => p.campus === site));
    for (const other of campuses.filter((c) => c !== site)) {
      hints.scope.campus = other;
      const changed = solveReference(f);
      assert.deepEqual(changed.picks, baseline.picks);
      assert.equal(changed.sequence.status, "review");
      assert.throws(
        () => applyReferenceSchedule(f, applied, () => crypto.randomUUID()),
        /stale_preview/,
      );
    }
  }
});
test("K09 reviewed order changes a timing tie only and is rechecked at save", () => {
  const { f, early, late, baseline, hints } = input();
  const p = solveReference(f);
  assert.deepEqual(order(p), [late, early]);
  assert.deepEqual(p.terms, baseline.terms);
  assert.equal(p.sequence.changes[0].source, hints.items[0].source);
  assert.deepEqual(p.sequence.changes[0].previous, ["1278", "1272"]);
  assert.deepEqual(p.sequence.changes[0].current, ["1272", "1278"]);
  assert.doesNotThrow(() =>
    applyReferenceSchedule(f, p, () => crypto.randomUUID()),
  );
  f.sequence.release = "c".repeat(64);
  assert.throws(
    () => applyReferenceSchedule(f, p, () => crypto.randomUUID()),
    /stale_preview/,
  );
});
test("K10 pending, withdrawn, out-of-scope, conflicting and switched-off hints leave qualification and timing alone", () => {
  for (const change of [
    ({ f }) => (f.sequence.enabled = false),
    ({ hints }) => (hints.items[0].status = "pending"),
    ({ hints }) => (hints.items[0].status = "withdrawn"),
    ({ hints }) => (hints.items[0].untilExclusive = "AU2027"),
    ({ hints }) => (hints.scope.campus = "MNS"),
    ({ hints }) => (hints.scope.version = "other"),
    ({ hints }) => (hints.catalogPublication = "stale"),
    ({ hints }) => (hints.referenceEdition = "stale"),
    ({ hints }) => (hints.knowledgeRelease = "c".repeat(64)),
    ({ hints, early, late }) =>
      hints.items.push({
        ...hints.items[0],
        course: early,
        before: late,
        claim: "f".repeat(64),
      }),
  ]) {
    const data = input();
    change(data);
    const p = solveReference(data.f);
    assert.deepEqual(p.picks, data.baseline.picks);
    assert.equal(p.sequence?.changes?.length ?? 0, 0);
  }
  const { f, early, late } = input();
  f.catalog.offerings
    .filter((x) => x.code === late)
    .forEach((x) => (x.rules = [clause(course(early))]));
  assert.deepEqual(order(solveReference(f)), [early, late]);
});
test("K09 scoped public lookup retries mixed versions and survives a service outage", async () => {
  const { loadSequence } =
    await import("../../src/lib/planning/reference-solver-sequence.ts");
  const { f, hints } = input();
  delete f.sequence;
  f.plan.title = "PRIVATE_SENTINEL";
  let reads = 0;
  const signal = new AbortController().signal;
  const sequence = await loadSequence(f, signal, async (url, init) => {
    reads++;
    assert.equal(init.credentials, "omit");
    assert.doesNotMatch(url, /PRIVATE_SENTINEL|TEST\+100|grade|mail|planId/);
    return Response.json({
      ...hints,
      catalogPublication: reads === 1 ? "older" : f.catalog.publication,
    });
  });
  assert.equal(reads, 2);
  assert.equal(sequence.release, hints.knowledgeRelease);
  const failed = await loadSequence(
    f,
    signal,
    async () => new Response(null, { status: 503 }),
  );
  const p = solveReference({ ...f, sequence: failed });
  assert.deepEqual(p.picks, solveReference(f).picks);
  assert.equal(p.sequence.status, "review");
});
