import assert from "node:assert/strict";
import test from "node:test";
import {
  savedCandidates,
  itemLink,
  inlineMarks,
  safeImage,
  reorder,
  resolveChanges,
} from "../../src/lib/lists/editor.ts";

test("import maps only catalog fields from favorites and links to the exact section", () => {
  const saved = {
    subject: "MATH",
    catalogNumber: "1151.01",
    title: "Calculus",
    termCode: "1268",
    campusCode: "MNS",
    sections: [],
    privateNotes: "private",
  };
  const section = {
    courseId: "1268-MATH-1151.01-MNS",
    courseLabel: "MATH 1151.01",
    courseTitle: "Calculus",
    section: {
      classNumber: "12345",
      instructors: [{ email: "private@example.com" }],
    },
  };
  const expected = {
    subject: "MATH",
    catalogNumber: "1151.01",
    title: "Calculus",
    term: "1268",
    campus: "MNS",
    classNumber: "",
  };
  const rows = savedCandidates([saved], [section]);
  assert.deepEqual(rows, [expected, { ...expected, classNumber: "12345" }]);
  assert.deepEqual(itemLink(rows[1]).query, {
    q: "MATH 1151.01",
    term: "1268",
    campus: "mns",
    course: "1268-MATH-1151.01-MNS",
    detailTab: "sections",
    focusSection: "12345",
  });
  assert.equal(itemLink(rows[0]).query.focusSection, undefined);
});
test("rich list descriptions parse only text formatting and keep markup as text", () => {
  assert.deepEqual(inlineMarks("Study **pairs** and *labs*"), [
    { kind: "text", value: "Study " },
    { kind: "strong", value: "pairs" },
    { kind: "text", value: " and " },
    { kind: "em", value: "labs" },
  ]);
  const content = "<img src=oops> [link](data:text/html,example)";
  assert.deepEqual(inlineMarks(content), [{ kind: "text", value: content }]);
  assert.equal(safeImage("https://img.example.org/book.png"), true);
  for (const value of [
    "http://insecure.example.org/",
    "data:image/svg+xml;base64,...",
    "https://a@site.org/",
    "javascript:void(0)",
    "//example.org/",
    "",
  ])
    assert.equal(safeImage(value), false);
});
test("reordering leaves original rows and stable identities intact", () => {
  const rows = [{ id: "A" }, { id: "B" }, { id: "C" }];
  assert.deepEqual(reorder(rows, 2, -1), [rows[0], rows[2], rows[1]]);
  assert.deepEqual(reorder(rows, 0, -1), rows);
  assert.deepEqual(
    rows.map((v) => v.id),
    ["A", "B", "C"],
  );
});
test("unresolved conflicts block submission, unchanged fields default to incoming and stale decisions are excluded", () => {
  const changes = [
    { key: "title", ours: "A", theirs: "B", conflict: true },
    { key: "year", ours: "", theirs: "1", conflict: false },
  ];
  assert.equal(resolveChanges(changes, {}), null);
  assert.deepEqual(
    resolveChanges(changes, { title: "ours", stale: "theirs" }),
    { title: "ours", year: "theirs" },
  );
  assert.deepEqual(resolveChanges(changes, { title: "theirs", year: "ours" }), {
    title: "theirs",
    year: "ours",
  });
});
