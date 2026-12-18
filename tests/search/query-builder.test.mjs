import test from "node:test";
import assert from "node:assert/strict";
import * as query from "../../src/lib/catalog/course-query.ts";

test("visual field edits preserve keywords and other exact filters", () => {
  assert.equal(typeof query.setCourseQueryFilter, "function");
  const changed = query.setCourseQueryFilter(
    'software prereq:"CSE 1223" instructor:"Jane Smith"',
    "prereq",
    "MATH 1151.01",
  );
  assert.deepEqual(query.parseCourseQuery(changed), {
    text: "software",
    filters: [
      { field: "prereq", value: "MATH 1151.01" },
      { field: "instructor", value: "Jane Smith" },
    ],
  });
  assert.equal(
    query
      .setCourseQueryFilter(changed, "subject", " CSE ")
      .includes("subject:CSE"),
    true,
  );
});

test("chips remove exactly one clause and keep repeated manual clauses", () => {
  assert.equal(typeof query.removeCourseQueryFilter, "function");
  const changed = query.removeCourseQueryFilter(
    'robotics prereq:"MATH 1151" prereq:"CSE 1223"',
    0,
  );
  assert.deepEqual(query.parseCourseQuery(changed), {
    text: "robotics",
    filters: [{ field: "prereq", value: "CSE 1223" }],
  });
  assert.equal(query.setCourseQueryFilter(changed, "prereq", ""), "robotics");
});

test("a visual edit cannot silently broaden malformed or oversized syntax", () => {
  assert.equal(typeof query.setCourseQueryFilter, "function");
  assert.throws(
    () => query.setCourseQueryFilter('prereq:"unfinished', "title", "Software"),
    /quote|filter/i,
  );
  assert.throws(
    () => query.setCourseQueryFilter("", "title", 'a "quoted" title'),
    /quote/i,
  );
  assert.throws(
    () => query.setCourseQueryFilter("x".repeat(195), "title", "Software"),
    /long/i,
  );
});

test("starting a prerequisite search replaces an old standalone code in both the scope and submission", () => {
  for (const text of [
    "PSYCH 1110",
    "PSYCH1100",
    "1100 PSYCH",
    "ＰＳＹＣＨ－１１００",
  ]) {
    assert.equal(
      query.setCourseQueryFilter(text, "prereq", "PSYCH 1100"),
      'prereq:"PSYCH 1100"',
    );
    const previous = query.parseCourseQuery(text + " subject:LING");
    const fields = { prereq: "PSYCH 1100" };
    assert.equal(
      query.editCourseQueryFields(previous, fields, "prereq"),
      "subject:LING",
    );
    assert.equal(
      query.editCourseQueryFields(previous, fields),
      'subject:LING prereq:"PSYCH 1100"',
    );
    assert.equal(previous.text, text);
  }
  const manual = 'PSYCH 3310 prereq:"PSYCH 1100"';
  assert.equal(
    query.setCourseQueryFilter(manual, "instructor", "Sam"),
    manual + " instructor:Sam",
  );
  assert.equal(
    query.setCourseQueryFilter("child development", "prereq", "PSYCH1100"),
    "child development prereq:PSYCH1100",
  );
});
