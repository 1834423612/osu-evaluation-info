import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractWorkload,
  compareWorkload,
} from "../../src/lib/syllabus/workload.ts";
const ref = {
  code: "SYNTHETIC",
  snapshotId: "snapshot-1",
  contentHash: "f".repeat(64),
  termId: "7",
  termCode: "1272",
  entityId: "11",
  subject: "TEST",
  catalogNumber: "1001.01",
  classNumber: "5728",
};
const document = (html) => ({
  code: ref.code,
  snapshotId: ref.snapshotId,
  contentHash: ref.contentHash,
  data: {
    snapshotId: ref.snapshotId,
    entry: ref,
    components: [{ id: "assessment", type: "text", html }],
  },
});
const extract = (html) => extractWorkload(document(html), ref);
test("K07 archived workloads require one exact version and section", () => {
  for (const field of Object.keys(ref)) {
    const mismatch = extractWorkload(document("<p>Final exam 30%</p>"), {
      ...ref,
      [field]: "changed",
    });
    assert.equal(
      mismatch.status,
      field === "termId" || field === "termCode" ? "historical" : "unmatched",
    );
    assert.deepEqual(mismatch.features, []);
  }
  const missing = document("<p>Final exam 10%</p>");
  missing.data.entry = { ...ref, classNumber: "" };
  assert.equal(extractWorkload(missing, ref).status, "unmatched");
});
test("K08 explicit negatives, assessment counts and weights remain independent", () => {
  const result = extract(
    "<p>No final exam</p><p>Optional presentation</p><p>Midterm 1: 25%</p><p>Midterm 2: 25%</p><p>4 assignments, drop lowest</p><p>Final project 50%</p><p>Extra credit 5%</p>",
  );
  const field = (name) => result.features.find((f) => f.name === name)?.value;
  assert.equal(field("finalExam"), false);
  assert.equal(field("presentation"), "optional");
  assert.equal(field("midterms"), 2);
  assert.deepEqual(field("assignments"), { assigned: 4, counted: 3 });
  assert.deepEqual(field("assessmentWeights"), { base: 100, extra: 5 });
  assert.ok(
    result.features.every(
      (f) => f.componentId === "assessment" && Number.isInteger(f.line),
    ),
  );
  assert.equal(compareWorkload(result, { noFinal: 1 }).confirmedNoFinal, true);
  const partial = extract("<p>Final project</p><p>Suggested reading 2004</p>");
  assert.equal(
    compareWorkload(partial, { noFinal: 1 }).confirmedNoFinal,
    false,
  );
  assert.deepEqual(compareWorkload(partial, { noFinal: 1 }), {
    confirmedNoFinal: false,
    cost: 0.5,
    coverage: 0,
    interval: [0, 1],
  });
  assert.equal(compareWorkload(partial, {}), null);
});
test("K08 ambiguous evidence cannot satisfy a hard preference", () => {
  for (const text of [
    "Final exam 30%",
    "May have a final exam",
    "No final project",
    "No final exam required unless specified",
    "No final exam</p><p>Final exam 30%",
    "<script>No final exam</script>",
  ]) {
    assert.equal(
      compareWorkload(extract("<p>" + text + "</p>"), { noFinal: 1 })
        .confirmedNoFinal,
      false,
      text,
    );
  }
  const facts = extract(
    "<p>Attendance required</p><p>Required textbook $53.55</p><p>3 hours per week</p><p>Remote exam</p><p>In-person exam</p><p>Midterm 60%</p><p>Final exam 55%</p>",
  );
  assert.equal(facts.features.find((f) => f.name === "weeklyHours").value, 3);
  assert.equal(
    facts.features.find((f) => f.name === "bookPriceUSD").value,
    53.55,
  );
  assert.ok(facts.issues.includes("assessment-weights"));
  assert.ok(facts.issues.includes("exam-location"));
  assert.throws(() => compareWorkload(facts, { noFinal: -1 }));
});
test("K08 standalone explicit no-final and countable assignment options preserve negatives", () => {
  const plain = extract(
    "<p>No final.</p><p>Complete 3 of 4 assignments</p><p>Readings 5-8 pages</p>",
  );
  assert.equal(compareWorkload(plain, { noFinal: 1 }).confirmedNoFinal, true);
  assert.deepEqual(
    plain.features.find((item) => item.name === "assignments")?.value,
    { assigned: 4, counted: 3 },
  );
  assert.equal(
    compareWorkload(extract("<p>No final project.</p>"), { noFinal: 1 })
      .confirmedNoFinal,
    false,
  );
});
