import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  buildCatalogCorpus,
  hydrateSearchPage,
  loadCatalogCorpus,
} from "../../src/lib/search/catalog-source.ts";
import * as suggestions from "../../src/lib/search/field-suggestions.ts";
import { searchCorpus } from "../../src/lib/search/results.ts";
import { sectionAvailabilityQuery } from "../../src/lib/catalog/section-availability.ts";

const snapshot = {
  run: "12345678-1234-1234-1234-123456789012",
  term: "1272",
  snapshotAt: "2026-11-12T00:00:00Z",
  terms: [{ code: "1272", label: "Spring 2027" }],
};
function wire(value) {
  const bytes = Buffer.from(JSON.stringify(value));
  return {
    data: bytes.toString("base64"),
    digest: createHash("sha256").update(bytes).digest("hex"),
  };
}
function rows(count = 1) {
  const courses = [],
    sections = [];
  for (let i = 0; i < count; i++) {
    const identity = {
      subject: "EXAMPLE",
      catalog_number: String(2200 + i),
      campus_code: "COL",
    };
    courses.push({
      ...identity,
      data: {
        subject: "EXAMPLE",
        subjectDesc: "Experimental Sciences",
        catalogNumber: identity.catalog_number,
        campusCode: "COL",
        courseId: String(100 + i),
        offeringNumber: "1",
        title: "Laboratory Methods",
        description: "Research methods for experimental science.",
        academicCareer: "Undergraduate",
      },
    });
    for (const [mode, component, number] of [
      ["In Person", "Lecture", 1],
      ["Distance Learning", "Laboratory", 2],
    ])
      sections.push({
        ...identity,
        data: {
          classNumber: `${i}${number}`,
          section: `${i}${number}`,
          sessionCode: "1",
          termCode: "1272",
          courseId: String(100 + i),
          courseOfferingNumber: 1,
          career: "UGRD",
          mode,
          instructionMode: mode,
          component,
          attributes: [],
          meetings: [],
        },
      });
  }
  return { courses, sections };
}
test("all selected facets must match the same section, and seats retain exact offering identifiers", () => {
  const source = rows(),
    corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const result = searchCorpus(corpus, {
    q: "laboratry methods",
    filters: { component: "lab", "instruction-mode": "dl" },
  });
  assert.equal(result.courses.length, 1);
  assert.equal(result.courses[0].sections.length, 1);
  assert(
    result.filters.some(
      (facet) => facet.slug === "subject" && facet.items[0].value === "example",
    ),
  );
  assert(
    result.filters.some(
      (facet) =>
        facet.slug === "instruction-mode" &&
        facet.items.some((item) => item.value === "dl"),
    ),
  );
  assert.equal(
    sectionAvailabilityQuery(result.courses[0].sections[0], result.courses[0])
      .courseOfferingNumber,
    "1",
  );
  assert.equal(
    searchCorpus(corpus, {
      q: "laboratory",
      filters: { component: "lec", "instruction-mode": "dl" },
    }).totalCourses,
    0,
  );
  assert.throws(
    () =>
      searchCorpus(corpus, {
        q: "laboratory",
        filters: { evening: "Evening" },
      }),
    /Unsupported/,
  );
});
test("indexed keyword reads skip section filters for unrelated documents", () => {
  const source = rows(40);
  source.courses[0].data.title = "Spectroscopy";
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const get = corpus.sections.get.bind(corpus.sections);
  const touched = new Set();
  corpus.sections.get = (id) => {
    touched.add(id);
    return get(id);
  };
  const unfiltered = searchCorpus(corpus, { q: "spectroscopy" });
  assert.equal(unfiltered.totalCourses, 1);
  assert.equal(touched.size, 0);
  const filtered = searchCorpus(corpus, {
    q: "spectroscopy",
    filters: { component: "lec" },
  });
  assert.equal(filtered.totalItems, 1);
  assert.equal(touched.size, 2);
});
test("pagination pins query, filters and generation; ranking never mutates the source corpus", () => {
  const source = rows(30),
    corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const input = { q: "laboratory methods", term: "1272", limit: 12 };
  const first = searchCorpus(corpus, input),
    second = searchCorpus(corpus, { ...input, cursor: first.nextCursor });
  assert.equal(first.totalCourses, 30);
  assert.equal(first.totalItems, 60);
  assert.equal(
    new Set([...first.courses, ...second.courses].map((course) => course.id))
      .size,
    24,
  );
  assert.throws(
    () =>
      searchCorpus(corpus, {
        ...input,
        q: "changed",
        cursor: first.nextCursor,
      }),
    /query/,
  );
  assert.throws(
    () =>
      searchCorpus(corpus, {
        ...input,
        campus: "all",
        cursor: first.nextCursor,
      }),
    /query/,
  );
  assert.equal(corpus.courses.values().next().value.searchMatch, undefined);
});
// Approximate a link where a full-term result cannot arrive before the
// statement timeout. A single transaction must keep both ordered streams pinned.
function batchReader(source, failSecondSectionRead = false) {
  const batches = { courses: [], sections: [] };
  const cursors = new Map();
  return {
    batches,
    cursors,
    async query(sql, values) {
      if (/^SELECT/.test(sql)) {
        throw Object.assign(new Error("term exceeds transfer budget"), {
          code: "57014",
        });
      }
      const start = /^DECLARE (\w+) NO SCROLL CURSOR FOR SELECT/.exec(sql);
      if (start) {
        assert.deepEqual(values, [snapshot.run, snapshot.term]);
        const name = sql.includes("course_snapshots") ? "courses" : "sections";
        assert.match(sql, /ORDER BY subject,catalog_number,campus_code/);
        assert(!cursors.has(start[1]));
        cursors.set(start[1], { name, position: 0 });
        return { rows: [] };
      }
      const close = /^CLOSE (\w+)$/.exec(sql);
      if (close) {
        assert(cursors.delete(close[1]));
        return { rows: [] };
      }
      const [, size, cursor] = /^FETCH FORWARD (\d+) FROM (\w+)$/.exec(sql);
      assert(Number(size) > 0 && Number(size) <= 2048);
      const state = cursors.get(cursor);
      if (
        failSecondSectionRead &&
        state.name === "sections" &&
        state.position > 0
      )
        throw Object.assign(new Error("section transfer interrupted"), {
          code: "57014",
        });
      const chunk = source[state.name].slice(
        state.position,
        state.position + Number(size),
      );
      state.position += chunk.length;
      batches[state.name].push(chunk.length);
      return { rows: chunk.map((row) => ({ ...row, ...wire(row.data) })) };
    },
  };
}

test("search preparation bounds course and section transfers across exact and partial batches", async () => {
  const source = rows(1025);
  source.sections.splice(-2);
  const reader = batchReader(source);
  const corpus = await loadCatalogCorpus(reader, snapshot);
  assert.deepEqual(reader.batches, {
    courses: [1024, 1],
    sections: [1024, 1024, 0],
  });
  assert.equal(reader.cursors.size, 0);
  assert.deepEqual(
    [...corpus.sections.keys()],
    source.sections.map((row) => snapshot.term + "-" + row.data.classNumber),
  );
  assert.equal(corpus.courses.size, 1024);
});

test("interrupted section transfer aborts before publishing a partial search corpus", async () => {
  const reader = batchReader(rows(520), true);
  await assert.rejects(loadCatalogCorpus(reader, snapshot), {
    code: "57014",
    message: "section transfer interrupted",
  });
  assert.deepEqual(reader.batches.sections, [1024]);
});

test("bulk decoding fails closed and visible timetable hydration leaves the index untouched", async () => {
  const source = rows();
  const reader = batchReader(source);
  const corpus = await loadCatalogCorpus(reader, snapshot);
  const result = searchCorpus(corpus, { q: "laboratory methods" });
  await hydrateSearchPage(
    {
      query: async () => ({
        rows: source.sections.map((row) => ({
          class_number: row.data.classNumber,
          ...wire({
            ...row.data,
            meetings: [
              {
                monday: true,
                startTime: "10:00 AM",
                endTime: "11:00 AM",
                instructors: [],
              },
            ],
          }),
        })),
      }),
    },
    corpus,
    result,
  );
  assert.deepEqual(result.courses[0].sections[0].meetings[0].days, [0]);
  assert.equal(
    corpus.courses.values().next().value.sections[0].meetings.length,
    0,
  );
  await assert.rejects(
    loadCatalogCorpus(
      {
        query: async () => ({ rows: [{ ...source.courses[0], ...wire([]) }] }),
      },
      snapshot,
    ),
    /Invalid published/,
  );
  await assert.rejects(
    loadCatalogCorpus(
      {
        query: async () => ({
          rows: [
            {
              ...source.courses[0],
              ...wire(source.courses[0].data),
              digest: "0".repeat(64),
            },
          ],
        }),
      },
      snapshot,
    ),
    /integrity/,
  );
});

test("field filters are applied before pagination and inspect full prerequisite text", () => {
  const source = rows(30);
  for (const [i, row] of source.courses.entries())
    row.data.description =
      i % 2
        ? "Prereq: MATH 1151.01. Not open to students with credit for MATH 1151.02."
        : "Discusses MATH 1151.01. Prereq: MATH 1151.02.";
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const first = searchCorpus(corpus, { q: 'prereq:"MATH 1151.01"', limit: 12 });
  assert.equal(first.totalCourses, 15);
  assert.equal(first.courses.length, 12);
  assert.ok(first.nextCursor);
  const next = searchCorpus(corpus, {
    q: 'prereq:"MATH 1151.01"',
    limit: 12,
    cursor: first.nextCursor,
  });
  assert.equal(next.courses.length, 3);
  assert.equal(
    new Set([...first.courses, ...next.courses].map((c) => c.id)).size,
    15,
  );
});
test("base course recommendation resolves every decimal variant in the selected campus", () => {
  const source = rows(8);
  for (const [i, row] of source.courses.entries()) {
    row.catalog_number = `2200.${String(i + 1).padStart(2, "0")}`;
    row.data.catalogNumber = row.catalog_number;
  }
  for (const row of source.sections)
    row.catalog_number =
      source.courses[Number(row.data.classNumber.slice(0, -1))].catalog_number;
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const result = searchCorpus(corpus, { q: "EXAMPLE 2200", limit: 24 });
  assert.equal(result.totalCourses, 8);
  assert.ok(result.courses.every((c) => c.catalogNumber.startsWith("2200.")));
  assert.equal(
    searchCorpus(corpus, { q: "EXAMPLE 2200.02" }).courses[0].catalogNumber,
    "2200.02",
  );
});

test("five scoped field vocabularies return real selectable values from matching courses and sections", () => {
  const source = rows(2);
  source.courses[0].data.description =
    "Software lab. Prereq: MATH 1151.01 or graduate standing. Not open to students with credit for CSE 1199.";
  source.courses[1].data.title = "Calculus";
  source.courses[1].data.description = "Prereq: ART 2000.";
  source.sections[0].data.meetings = [
    { instructors: [{ displayName: "Janet Smith" }] },
  ];
  source.sections[1].data.meetings = [
    { instructors: [{ displayName: "Jane Smythe" }] },
  ];
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const scope = {
    campus: "col",
    q: "laboratory",
    filters: { component: "lec" },
  };
  const options = (field, needle, scoped = scope) =>
    suggestions
      .suggestFieldValues(
        suggestions.collectFieldValues(corpus, scoped, field),
        field,
        needle,
      )
      .map((option) => option.value);
  for (const [field, needle, value] of [
    ["subject", "experimntal sciences", "EXAMPLE"],
    ["instructor", "Ja* Sm*", "Janet Smith"],
    ["title", "methdos lab", "Laboratory Methods"],
    ["number", "2020", "2200"],
    ["prereq", "math 115", "MATH 1151.01"],
    ["prereq", "gradute stand", "graduate standing"],
  ])
    assert.deepEqual(options(field, needle), [value], field + " " + needle);
  assert.deepEqual(options("prereq", "1199"), []);
  assert.deepEqual(options("prereq", "2000"), []);
  assert.deepEqual(options("instructor", "smythe"), []);
  assert.deepEqual(options("title", "methods", { campus: "mns" }), []);
});

test("literal field values rank ahead of spelling alternatives and flag their match quality", () => {
  const source = rows(2);
  source.courses[0].data.title = "Sofware";
  source.courses[1].data.title = "Software";
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const result = searchCorpus(corpus, { q: "title:Software" });
  assert.deepEqual(
    result.courses.map((course) => [course.title, course.searchMatch.mode]),
    [
      ["Software", "exact"],
      ["Sofware", "fuzzy"],
    ],
  );
});

test("a subject name prefix matches, while a real subject code takes precedence across all course names", () => {
  const source = rows(2);
  for (const [i, code, name] of [
    [0, "CSE", "Computer Science"],
    [1, "COMP", "Composition Studies"],
  ]) {
    source.courses[i].subject = source.courses[i].data.subject = code;
    source.courses[i].data.subjectDesc = name;
    source.sections[i * 2].subject = source.sections[i * 2 + 1].subject = code;
  }
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const codes = (q) =>
    searchCorpus(corpus, { q }).courses.map((course) => course.subject);
  assert.deepEqual(codes("subject:Comput"), ["CSE"]);
  assert.deepEqual(codes("subject:comp"), ["COMP"]);
  assert.deepEqual(codes("subject:co"), []);
});

test("field vocabularies follow the restored generation and retain distinct raw clause identities", async () => {
  const suggest = suggestions.createFieldSuggestionSearch();
  const source = rows();
  const first = buildCatalogCorpus(source.courses, source.sections, snapshot);
  source.courses[0].data.title = "Laboratory Safety";
  const repaired = buildCatalogCorpus(source.courses, source.sections, {
    ...snapshot,
    run: "12345678-1234-1234-1234-123456789099",
  });
  assert.deepEqual(
    await suggest(first, { q: "number:２２００" }, "title", "lab"),
    [],
  );
  assert.deepEqual(
    (await suggest(first, { q: "number:2200" }, "title", "lab")).map(
      (x) => x.value,
    ),
    ["Laboratory Methods"],
  );
  assert.deepEqual(
    (await suggest(repaired, { q: "number:2200" }, "title", "lab")).map(
      (x) => x.value,
    ),
    ["Laboratory Safety"],
  );
});

test("a plain instructor name returns only sections with one matching person in scope", () => {
  const source = rows(2);
  source.sections[0].data.meetings = [
    { instructors: [{ displayName: "Jane Smith" }] },
  ];
  source.sections[1].data.meetings = [
    { instructors: [{ displayName: "Ben Park" }] },
  ];
  source.sections[2].data.meetings = [
    {
      instructors: [{ displayName: "Jane Lee" }, { displayName: "Paul Smith" }],
    },
  ];
  const corpus = buildCatalogCorpus(source.courses, source.sections, snapshot);
  const result = searchCorpus(corpus, { q: "Smith, Jane" });
  assert.deepEqual(
    result.courses.map((course) => course.catalogNumber),
    ["2200"],
  );
  assert.deepEqual(result.courses[0].searchMatch.instructorNames, [
    "Jane Smith",
  ]);
  assert.equal(result.matchedSections, 1);
  assert.equal(result.courses[0].sections[0].classNumber, "01");
  assert.equal(result.courses[0].sectionsPartial, true);
  assert.equal(
    searchCorpus(corpus, { q: "Jane Smith", filters: { component: "lab" } })
      .totalCourses,
    0,
  );
  const mixed = searchCorpus(corpus, { q: "laboratory Jane" });
  assert.equal(mixed.matchedSections, 2);
  assert.ok(
    mixed.courses.every((course) => !course.searchMatch.instructorNames),
    "a mixed-field result must not claim the whole query matched an instructor name",
  );
  assert.equal(
    searchCorpus(corpus, {
      q: "laboratory Jane",
      filters: { component: "lab" },
    }).totalCourses,
    0,
  );
  assert.equal(
    searchCorpus(corpus, { q: "Laboratory Methods" }).matchedSections,
    4,
  );
});
