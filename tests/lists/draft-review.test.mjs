import assert from "node:assert/strict";
import { test } from "node:test";
import { draftChecks, courseCodes } from "../../src/lib/lists/draft-review.ts";
const item = {
  subject: "MATH",
  catalogNumber: "1151",
  title: "Calculus",
  term: "1268",
  campus: "COL",
  classNumber: "123",
  note: "Bring notes",
  score: 4,
  id: "a",
};
const section = (id, overrides) => ({ ...item, id, ...overrides });
const groups = [
  {
    id: "one",
    title: "Core",
    items: [
      item,
      section("b", { classNumber: "456" }),
      section("c", { campus: "MNS" }),
      section("d", { term: "1272" }),
    ],
  },
  {
    id: "two",
    title: "Other",
    items: [
      section("e", { subject: " math ", note: "   " }),
      section("f", { classNumber: "" }),
      section("g", { catalogNumber: "1151.01" }),
      section("h", { term: "" }),
    ],
  },
  { id: "three", title: "Lab", items: [] },
];
test("draft checks point to stable fields and compare full offering identities across groups", () => {
  const copy = structuredClone(groups);
  const checks = draftChecks(groups, "2026 秋季");
  assert.deepEqual(
    checks.map((c) => [c.target, c.issues]),
    [
      ["list-note-d", ["term"]],
      ["list-note-e", ["repeat", "note"]],
      ["list-group-three", ["empty"]],
    ],
  );
  assert.deepEqual(checks[1].first, [1, 1]);
  assert.deepEqual(groups, copy);
  for (const term of ["", "Custom schedule", "Autumn 2026", "1268"]) {
    const rows = draftChecks(groups, term);
    assert.equal(
      rows.some((c) => c.issues.includes("term")),
      !!term && term !== "Custom schedule",
    );
  }
});
test("copy only distinct codes in visible order, retaining suffixes and multi-word subjects", () => {
  assert.equal(courseCodes(groups[0].items), "MATH 1151");
  assert.equal(
    courseCodes([
      section("X", { subject: "ENGR ED", catalogNumber: "1181.01" }),
      ...groups[1].items,
    ]),
    "ENGR ED 1181.01\nMATH 1151\nMATH 1151.01",
  );
  assert.equal(courseCodes([]), "");
});
