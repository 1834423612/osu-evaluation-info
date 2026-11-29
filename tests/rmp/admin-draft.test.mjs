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
