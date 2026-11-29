import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

test("saved search indexes collection labels locally and refreshes membership with a new snapshot", async () => {
  assert.ok(existsSync("src/lib/saved/search.ts"));
  const { createSavedSearchIndex } =
    await import("../../src/lib/saved/search.ts");
  const course = {
    kind: "course",
    payload: {
      id: "c",
      subject: "CSE",
      catalogNumber: "2221",
      title: "软件设计",
      term: "Spring 2027",
      campus: "Columbus",
    },
  };
  const teacher = {
    kind: "instructor",
    payload: { id: "rmp:1", name: "José Smith", courses: [] },
  };
  const group = { name: "选课清单", tags: ["résumé"], members: ["course:c"] };
  const index = createSavedSearchIndex([course, teacher], [group]);
  assert.deepEqual(index.search("resume CSE2221"), [course]);
  assert.deepEqual(index.search("设计 选课"), [course]);
  assert.deepEqual(index.search("smith jose"), [teacher]);
  assert.deepEqual(index.search("résumé smith"), []);
  const moved = createSavedSearchIndex(
    [course, teacher],
    [{ ...group, members: ["instructor:rmp:1"] }],
  );
  assert.deepEqual(moved.search("resume CSE2221"), []);
  assert.deepEqual(moved.search("résumé smith"), [teacher]);
});
