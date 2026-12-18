import assert from "node:assert/strict";
import test from "node:test";
import {
  filterGroups,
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
test("saved picker uses real folder membership, independent sections and unfiled items without leaking private organization", async () => {
  const { favoriteSources } = await import("../../src/lib/lists/editor.ts");
  assert.equal(typeof favoriteSources, "function");
  const courses = ["a", "b"].map((id, i) => ({
    id,
    subject: "CSE",
    catalogNumber: "222" + i,
    title: "Private choices",
    termCode: "1268",
    campusCode: "COL",
  }));
  const section = {
    id: "a:123",
    courseId: "1268-CSE-2220-COL",
    courseTitle: "Section",
    courseLabel: "CSE 2220",
    section: { classNumber: "123" },
  };
  const folders = [
    {
      id: "one",
      name: "Hidden",
      members: ["course:a", "section:a:123", "instructor:5", "course:missing"],
    },
    { id: "two", name: "Other", members: ["section:a:123"] },
    { id: "three", name: "Empty", members: ["syllabus:1"] },
  ];
  const result = favoriteSources(courses, [section], folders);
  assert.deepEqual(
    result.map((x) => [x.id, x.rows.length]),
    [
      ["all", 3],
      ["one", 2],
      ["two", 1],
      ["three", 0],
      ["unfiled", 1],
    ],
  );
  assert.equal(result[2].rows[0].classNumber, "123");
  assert.equal(result.at(-1).rows[0].catalogNumber, "2221");
  assert.equal(JSON.stringify(result[1].rows).includes("Hidden"), false);
});
test("audience and topic suggestions match both languages, abbreviations and deliberate custom choices", async () => {
  const { suggestions } = await import("../../src/lib/lists/suggestions.ts");
  assert.ok(
    suggestions("major", "cse", "zh").some((option) =>
      option.value.includes("计算机科学"),
    ),
  );
  assert.ok(
    suggestions("major", "统计", "en").some(
      (option) => option.value === "Statistics",
    ),
  );
  assert.ok(suggestions("term", "2027", "zh", 2026).length >= 3);
  assert.ok(suggestions("session", "7", "zh").length >= 2);
  assert.ok(
    suggestions("tags", "lab", "zh").some(
      (option) => option.value === "实验课",
    ),
  );
  assert.deepEqual(suggestions("tags", "Project studio 88", "en"), []);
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

test("a complete course code in a list cannot broaden to a nearby subject", () => {
  const groups = [
    {
      id: "x",
      title: "Subjects",
      items: ["ART", "ARTEDUC", "BIOLOGY", "UROLOGY"].map((subject) => ({
        id: subject,
        subject,
        catalogNumber: "1100",
        title: "Foundations",
        campus: "COL",
        term: "1272",
      })),
    },
  ];
  for (const subject of ["ART", "BIOLOGY"]) {
    const found = filterGroups(groups, subject + " 1100", "author");
    assert.deepEqual(
      found[0].items.map((i) => i.subject),
      [subject],
    );
  }
});

test("list search corrects words and compact subjects without changing course numbers or reading order", () => {
  const course = {
    id: "a",
    subject: "PSYCH",
    catalogNumber: "1100.01",
    campus: "COL",
    title: "Introduction to Psychology",
    classNumber: "52134",
    term: "1272",
    score: 3,
    note: "Behavioral science",
  };
  const groups = [
    {
      id: "core",
      title: "Core",
      items: [
        course,
        { ...course, id: "b", catalogNumber: "1100.02", score: 5 },
      ],
    },
  ];
  const ids = (query, order = "author") =>
    filterGroups(groups, query, order).flatMap((group) =>
      group.items.map((item) => item.id),
    );
  assert.deepEqual(ids("PSYHC1100.01"), ["a"]);
  assert.deepEqual(ids("PSYCH 1100.03"), []);
  assert.deepEqual(ids("psycholgy", "rated"), ["b", "a"]);
  assert.deepEqual(ids("behavorial core"), ["a", "b"]);
  assert.deepEqual(ids("ＰＳＹＣＨ１１００．０２"), ["b"]);
});

test("term browsing keeps original sections anchored and course moves preserve annotations", async () => {
  const { semesterCode, itemLink, moveCourse } =
    await import("../../src/lib/lists/editor.ts");
  assert.equal(semesterCode("Autumn 2026"), "1268");
  assert.equal(semesterCode("2027 春季"), "1272");
  assert.equal(semesterCode("Summer 2025"), "1254");
  assert.equal(semesterCode("Spring"), "");
  const item = {
    id: "a",
    subject: "MATH",
    catalogNumber: "1151",
    campus: "COL",
    title: "Calculus",
    classNumber: "123",
    term: "1268",
    score: 4,
    note: "Hands-on lab",
  };
  assert.deepEqual(itemLink(item, "1272").query, {
    q: "MATH 1151",
    term: "1272",
    campus: "col",
  });
  assert.equal(itemLink(item, "1268").query.focusSection, "123");
  const groups = [
    { id: "x", title: "Core", items: [item] },
    { id: "y", title: "Backup", items: [] },
  ];
  assert.deepEqual(moveCourse(groups, "a", "y")[1].items, [item]);
  assert.deepEqual(moveCourse(groups, "a", "no"), groups);
  assert.equal(groups[0].items.length, 1);
  assert.equal(filterGroups(groups, "LAB", "rated")[0].items[0], item);
  assert.deepEqual(filterGroups(groups, "biology", "author"), []);
});
