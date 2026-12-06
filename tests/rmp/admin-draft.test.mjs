import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
test("bulk target edits clear corrected validation errors while retaining evidence and version conflicts", async () => {
  assert.ok(existsSync("src/lib/rmp/admin-draft.ts"));
  const { retainRmpDraftIssues } =
    await import("../../src/lib/rmp/admin-draft.ts");
  const first = { professorId: "1", campus: "COL", token: "1131" },
    second = { professorId: "2", campus: "COL", token: "1100" };
  const issues = [
    { ...first, code: "unknown_official_course" },
    { ...first, code: "evidence_changed" },
    { ...second, code: "version_conflict" },
    { ...second, code: "unknown_official_course" },
  ];
  assert.deepEqual(
    retainRmpDraftIssues(issues, [first, second]).map((issue) => issue.code),
    ["evidence_changed", "version_conflict"],
  );
  assert.equal(
    retainRmpDraftIssues(issues, [first]).length,
    3,
    "unchanged rows retain their validation errors",
  );
});

test("grid tracks changed cells and reverts a restored course to its original state", async () => {
  const { gridFields, updateFields, editedFields, draftIssue, decisionItem } =
    await import("../../src/lib/rmp/admin-draft.ts");
  const row = {
    professorId: "1",
    campus: "COL",
    token: "BIO113",
    courseKey: null,
    state: "unresolved",
    version: 4,
    recordFingerprint: "a".repeat(64),
    evidenceUrls: [],
    manualReason: null,
  };
  const before = gridFields(row),
    typed = updateFields(row, before, { course: "BIOLOGY 1113" });
  assert.deepEqual(editedFields(row, typed), ["action", "course"]);
  assert.equal(draftIssue({ row, fields: typed }), "invalid_reason");
  assert.deepEqual(
    editedFields(row, updateFields(row, typed, { course: "" })),
    [],
  );
  const fields = updateFields(row, typed, {
    reason: "Checked the quarter conversion.",
    links: "https://registrar.osu.edu",
  });
  assert.equal(draftIssue({ row, fields }), null);
  const item = decisionItem({ row, fields });
  assert.equal(item.courseKey, "BIOLOGY1113");
  assert.equal(item.expectedVersion, 4);
  assert.equal(item.recordFingerprint, row.recordFingerprint);
  assert.equal(
    draftIssue({
      row,
      fields: { ...fields, links: "https://user:pass@example.org" },
    }),
    "invalid_links",
  );
  assert.equal(updateFields(row, fields, { action: "reject" }).course, "");
});

test("match explanations distinguish candidate interpretations and teaching evidence", async () => {
  const { courseMatchReason, candidateTeachingEvidence } =
    await import("../../src/lib/rmp/course-match-reason.ts");
  const base = {
    automaticState: "ambiguous",
    reason: "ambiguous_subject",
    token: "1100",
  };
  assert.match(courseMatchReason(base, true), /缺少学科/);
  assert.match(
    courseMatchReason({ ...base, token: "CS202" }, false),
    /abbreviation/,
  );
  assert.match(
    courseMatchReason({ ...base, reason: "compact_decimal_collision" }, true),
    /分班号/,
  );
  assert.match(
    courseMatchReason({ ...base, reason: "unverified_subject" }, false),
    /unverified/,
  );
  assert.match(
    courseMatchReason({ ...base, automaticState: "stale" }, true),
    /失效/,
  );
  const evidence = {
    official_teaching_courses: ["MATH1100"],
    verified_subjects: ["MATH", "STAT"],
  };
  assert.match(candidateTeachingEvidence("MATH1100", evidence, true), /该课程/);
  assert.match(candidateTeachingEvidence("STAT1100", evidence, true), /此学科/);
  assert.match(
    candidateTeachingEvidence("ART1100", evidence, false),
    /No teaching evidence/,
  );
  assert.match(
    candidateTeachingEvidence("MATH1100", {}, false),
    /No teaching evidence/,
  );
});
