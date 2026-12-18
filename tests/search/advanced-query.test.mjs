import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCourseQuery,
  matchesCourseQuery,
} from "../../src/lib/catalog/course-query.ts";
import { createIndexedCatalogSearch } from "../../src/lib/search/client.ts";
const course = {
  subject: "CSE",
  catalogNumber: "2221",
  title: "Software I",
  description:
    "Uses MATH 1151 in examples. Prereq: CSE 1223 or CSE 1222. Not open to students with credit for 2231.",
  sections: [{ instructors: [{ name: "Jane Smith" }] }],
};
test("field filters combine with plain keywords and preserve decimal identifiers", () => {
  const query = parseCourseQuery(
    'software prereq:"CSE 1223" instructor:"Jane Smith"',
  );
  assert.equal(query.text, "software");
  assert.equal(query.filters.length, 2);
  assert.equal(matchesCourseQuery(course, query), true);
  assert.equal(
    matchesCourseQuery(course, parseCourseQuery('prereq:"MATH 1151"')),
    false,
  );
  assert.equal(
    matchesCourseQuery(
      { ...course, description: "Prereq: MATH 1151.01 or 1152." },
      parseCourseQuery('prereq:"MATH 1151.02"'),
    ),
    false,
  );
  assert.equal(
    matchesCourseQuery(
      { ...course, description: "Prereq: MATH 1151.01 or 1152." },
      parseCourseQuery('prereq:"MATH 1151.01"'),
    ),
    true,
  );
  assert.equal(
    matchesCourseQuery(course, parseCourseQuery('title:"Software I"')),
    true,
  );
});
test("malformed advanced syntax reports errors instead of silently broadening", () => {
  for (const q of ["prereq:", 'prereq:"CSE 1223', "teacher:Jane"])
    assert.throws(() => parseCourseQuery(q), /filter|quote|field/i);
  assert.equal(
    matchesCourseQuery(
      { ...course, description: "MATH 1151 is discussed." },
      parseCourseQuery('prereq:"MATH 1151"'),
    ),
    false,
  );
});
test("advanced filters never fall back to official keyword semantics", async () => {
  let live = 0,
    direct = 0;
  const search = createIndexedCatalogSearch(
    async () => Response.json({}, { status: 503 }),
    async () => {
      live++;
      return {};
    },
    async () => {
      direct++;
      return null;
    },
  );
  await assert.rejects(
    search("/api/catalog?" + new URLSearchParams({ q: 'prereq:"CSE 1223"' })),
    /filter|indexed|archive/i,
  );
  assert.equal(live, 0);
  assert.equal(direct, 0);
});

test("combined prerequisite/corequisite headings share the planner's recognition", () => {
  assert.equal(
    matchesCourseQuery(
      { ...course, description: "Prerequisites and Corequisites: MATH 1151." },
      parseCourseQuery('prereq:"MATH 1151"'),
    ),
    true,
  );
  assert.equal(
    matchesCourseQuery(
      { ...course, description: "Prereq or concur: MATH 1151." },
      parseCourseQuery('prereq:"MATH 1151"'),
    ),
    true,
  );
});

test("an instructor phrase cannot span two different people's names", () => {
  const coTaught = {
    ...course,
    sections: [{ instructors: [{ name: "John Smith" }, { name: "Jane Doe" }] }],
  };
  assert.equal(
    matchesCourseQuery(coTaught, parseCourseQuery('instructor:"Smith Jane"')),
    false,
  );
  assert.equal(
    matchesCourseQuery(coTaught, parseCourseQuery('instructor:"Jane Doe"')),
    true,
  );
});

test("advanced text matches all terms in one field with bounded typos and instructor globs", () => {
  const target = {
    ...course,
    title: "Introduction to Software Engineering",
    description: "Prereq: Graduate standing or MATH 1151.01.",
  };
  for (const q of [
    'title:"enginerng softwrae"',
    'instructor:"Ja* Sm*"',
    'instructor:"Smth Jane"',
    'prereq:"gradute standing"',
  ])
    assert.equal(matchesCourseQuery(target, parseCourseQuery(q)), true, q);
  for (const q of [
    'title:"software standing"',
    'instructor:"* *"',
    'instructor:"Ja* Jo*"',
    'prereq:"MATH 1151.02"',
    "number:2212",
    "subject:CSX",
  ])
    assert.equal(matchesCourseQuery(target, parseCourseQuery(q)), false, q);
});

test("multi-word subject names match within their own field and all parts of an instructor name count", () => {
  const named = {
    ...course,
    subjectName: "Computer Science and Engineering",
    sections: [{ instructors: [{ name: "Jane Miller" }] }],
  };
  assert.equal(
    matchesCourseQuery(named, parseCourseQuery('subject:"compter science"')),
    true,
  );
  assert.equal(
    matchesCourseQuery(named, parseCourseQuery('instructor:"Jane May"')),
    false,
  );
});

test("full-width prerequisite codes must name the same contiguous published reference", () => {
  for (const value of ["MATH 1151.01", "MATH １１５１.０１"]) {
    const query = parseCourseQuery('prereq:"' + value + '"');
    assert.equal(
      matchesCourseQuery(
        { ...course, description: "Prereq: MATH placement or STAT 1151.01." },
        query,
      ),
      false,
    );
    assert.equal(
      matchesCourseQuery(
        { ...course, description: "Prereq: MATH 1151.02." },
        query,
      ),
      false,
    );
    assert.equal(
      matchesCourseQuery(
        { ...course, description: "Prereq: MATH 1151.01." },
        query,
      ),
      true,
    );
  }
});

test("prerequisite codes inherit a subject only inside a course list and preserve the exact suffix", () => {
  function matches(description, value = "PSYCH 1100", subject = "PSYCH") {
    return matchesCourseQuery(
      {
        ...course,
        subject,
        subjectName: subject === "PSYCH" ? "Psychology" : subject,
        description,
      },
      parseCourseQuery('prereq:"' + value + '"'),
    );
  }
  for (const value of [
    "PSYCH 1100",
    "psych1100",
    "Psychology 1100",
    "1100 PSYCH",
    "PSYHC1100",
    "ＰＳＹＣＨ １１００",
  ]) {
    assert.ok(
      matches("Prereq: Honors standing, and 1100, 1100H or 1100E.", value),
      value,
    );
  }
  assert.ok(
    matches("Prereq: Psych 1000 (100), 1100 or 1100H.", "psych1100", "LING"),
  );
  assert.ok(matches("Prereq: Math 1151. Prereq or concur: 1100."));
  assert.ok(
    matches(
      "Prereq: PSYCH1100 or permission of instructor.",
      "PSYCH 1100",
      "LING",
    ),
  );
  assert.ok(matches("Prereq: 1100.01H or 1100.02.", "psych1100.01H"));
  for (const negative of [
    "Prereq: 1100H or 1100.01, 1100.02, or 1100.xx.",
    "Prereq: Math 1000 or 1100.",
    "Prereq: PSYCH placement or STAT 1100.",
    "Prereq: Anthro 1100.",
    "Prereq: 2220. Not open to students with credit for 1100.",
    "Prereq: 2220. Co-req: 1100.",
    "Prereq: 2220. Concur: 1100.",
    "Uses 1100. No prerequisites.",
  ])
    assert.equal(matches(negative), false, negative);
  assert.ok(matches("Prereq: psychology 1100.", "PSYCH 1100", "LING"));
  assert.ok(matches("Prereq: psych 1100.", "Psychology 1100", "LING"));
  assert.equal(matches("Prereq: 1100.", "psych1110"), false);
  assert.equal(matches("Prereq: 1100.", "PSYCH 1100", "MATH"), false);
});

test("prerequisites keep list context through wildcard variants and stop at a separate enrollment restriction", () => {
  function accepts(subject, description, code) {
    return matchesCourseQuery(
      { ...course, subject, description },
      parseCourseQuery('prereq:"' + code + '"'),
    );
  }
  const mixed = "Prereq: Math 1152, 1161.xx, 1172, 1181, or equiv.";
  assert.equal(accepts("STAT", mixed, "MATH 1172"), true);
  assert.equal(accepts("STAT", mixed, "STAT 1172"), false);
  assert.equal(accepts("STAT", mixed, "MATH 1161"), false);
  assert.equal(
    accepts(
      "PSYCH",
      "Prereq: one of the following: 2367.02, 3331, or 3331H.",
      "PSYCH 3331",
    ),
    true,
  );
  assert.equal(
    accepts(
      "ASTRON",
      "Prereq: GE foundation natural sci course, and Math 1050 or above.",
      "MATH 1050",
    ),
    true,
  );
  assert.equal(
    accepts(
      "CSE",
      "Prereq: 2221. Concur (for students with credit for 2221): 2231.",
      "CSE 2231",
    ),
    false,
  );
  assert.equal(
    accepts(
      "FILMSTD",
      "Prereq: 2220. Not available to students with credit for 5194.",
      "FILMSTD 5194",
    ),
    false,
  );
  assert.equal(
    accepts(
      "LING",
      "Prereq: 3 credit hours in Linguistics, and 2000.",
      "LING 2000",
    ),
    true,
  );
  assert.equal(
    accepts("CSE", "Prereq: CSE 2221. GE foundation: MATH 1151.", "MATH 1151"),
    false,
  );
});

test("a new prerequisite heading resumes retrieval after a concurrent-only requirement", () => {
  const sample = {
    ...course,
    subject: "SOCWORK",
    description:
      "Prereq: 3501 and 3502. Concur: 4188.01, 4188.02 or 4188.03. Prereq or concur: 4501 or 4502.",
  };
  for (const [no, expected] of [
    ["3501", true],
    ["4188.01", false],
    ["4501", true],
    ["4502", true],
  ])
    assert.equal(
      matchesCourseQuery(sample, parseCourseQuery("prereq:SOCWORK" + no)),
      expected,
      no,
    );
});
