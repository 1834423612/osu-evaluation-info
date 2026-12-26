import test from "node:test";
import assert from "node:assert/strict";
import {
  reviewCase,
  reviewBatch,
  reviewDisplay,
  validateDecision,
} from "../../src/lib/history/review.ts";
const other = {
  kind: "evaluation",
  campus: "COL",
  subject: "ARTEDUC",
  catalog: "7000.1",
  course_id: null,
  offering: null,
  career: null,
  cancelled: false,
};
const base = {
  key: "1262/0003",
  class_number: "0003",
  campus: "COL",
  subject: "ARTEDUC",
  catalog: "7000.10",
  term: "1262",
  inferred: false,
  disputed: true,
  stamp: "batch1",
  grade_url: "https://foia.grades.llc/schools/osu/requests/43eeb95c",
  schedule_url: null,
  collision: false,
  claims: [other],
};
test("format-only review never equates different classes, suffixes or subject codes", () => {
  const c = reviewCase(base);
  assert.equal(c.kind, "format");
  assert.equal(c.eligible, true);
  assert.equal(c.state, "pending");
  assert.equal(c.source, base.grade_url);
  assert.equal(
    reviewCase({ ...base, grade_url: "javascript:alert(1)" }).eligible,
    false,
  );
  for (const v of [
    { collision: true },
    { inferred: true },
    { claims: [] },
    { claims: [other, { ...other, subject: "ART" }] },
    ...[
      { campus: "MNS" },
      { subject: "ART" },
      { catalog: "7000" },
      { catalog: "7000.01" },
      { catalog: "07000.10" },
      { catalog: "7000.010" },
      { catalog: "7000.10H" },
      { catalog: "7000.20" },
      { kind: "catalog" },
      { cancelled: true },
      { catalog: "7000.10" },
    ].map((p) => ({ claims: [{ ...other, ...p }] })),
  ]) {
    assert.equal(
      reviewCase({ ...base, ...v }).eligible,
      false,
      JSON.stringify(v),
    );
  }
  assert.equal(
    reviewCase({
      ...base,
      catalog: "7332.01",
      claims: [{ ...other, catalog: "7332" }],
    }).eligible,
    false,
  );
  assert.equal(
    reviewCase({
      ...base,
      catalog: "7000.20",
      claims: [{ ...other, catalog: "7000.2" }],
    }).eligible,
    true,
  );
});
test("review is versioned, reversible and never a planning override", () => {
  const c = reviewCase(base);
  const approval = {
    id: "1",
    digest: c.digest,
    decision: "release",
    actor: "test",
    note: "reviewed evidence",
    created: "now",
  };
  assert.equal(reviewCase(base, approval).state, "release");
  assert.equal(
    reviewCase({ ...base, stamp: "batch2" }, approval).state,
    "pending",
  );
  assert.equal(reviewCase({ ...base, claims: [] }, approval).state, "pending");
  assert.equal(
    reviewCase(base, { ...approval, decision: "reopen" }).state,
    "pending",
  );
  assert.ok(reviewDisplay({ detail: true }));
  assert.ok(reviewDisplay({ latestBefore: "1272" }));
  for (const q of [
    {},
    { detail: true, identities: [{}] },
    { detail: true, publication: "abc" },
    { asOf: "2026", detail: true },
  ])
    assert.equal(reviewDisplay(q), false);
  assert.doesNotThrow(() => validateDecision(c, { ...c }, "release"));
  assert.throws(() => validateDecision(reviewCase(base, approval), c, "hold"));
  assert.throws(() =>
    validateDecision(reviewCase({ ...base, stamp: "new" }), c, "release"),
  );
  const danger = reviewCase({ ...base, collision: true });
  assert.throws(() => validateDecision(danger, danger, "release"));
});
test("strict, bounded batch input does not accept forged claims or the same case twice", () => {
  const { key, digest, revision } = reviewCase(base);
  const value = {
    items: [{ key, digest, revision }],
    decision: "hold",
    note: "different subject",
  };
  assert.ok(reviewBatch.safeParse(value).success);
  for (const bad of [
    { note: " " },
    { note: "😀😀" },
    { note: "embedded\0null" },
    { items: [] },
    { decision: "delete" },
    { actor: "root" },
    { items: [...value.items, ...value.items] },
    { items: [{ key, digest, revision, eligible: true }] },
    {
      items: Array.from({ length: 51 }, (_, i) => ({
        key: "1262/" + i,
        digest,
        revision,
      })),
    },
  ])
    assert.equal(reviewBatch.safeParse({ ...value, ...bad }).success, false);
});
