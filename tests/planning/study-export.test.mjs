import assert from "node:assert/strict";
import test from "node:test";
import { fixture, record, clause, course } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import {
  studyExport,
  studyPages,
} from "../../src/lib/planning/study-export.ts";

function example() {
  const input = fixture(
    { children: ["TEST 1210", "TEST 2210", "TEST 3210"] },
    {
      terms: ["1272", "1278"],
      "TEST 2210": { rules: [clause(course("TEST 1210"))] },
      "TEST 3210": { rules: [clause(course("TEST 2210"))] },
      options: { forecast: true },
    },
  );
  record(input, "TEST 1210", "planned", "Spring2027", 99);
  return input;
}

test("the reusable assessment terms are identical to the legacy public projection", async () => {
  const { studyTerms } = await import("../../src/lib/planning/study-export.ts");
  const input = example();
  const preview = solveReference(input);
  const legacy = studyExport(input, preview, "en");
  assert.equal(legacy.schema, "waho.study-plan.v1");
  assert.deepEqual(Object.keys(legacy.review).sort(), [
    "blockedByExisting",
    "checks",
    "gaps",
    "limited",
  ]);
  assert.equal(typeof studyTerms, "function");
  assert.deepEqual(studyTerms(input, preview, "en"), legacy.terms);
});

test("the shareable plan keeps published and estimated hours separate and omits private records", () => {
  const input = example();
  record(input, "PAST 1234", "completed", "Autumn2026");
  record(input, "DROP 1000", "withdrawn", "Spring2027");
  const preview = solveReference(input);
  Object.assign(input.plan.semesters[0].courses[0], {
    grade: "private-grade",
    title: "private-title",
    documentId: "private-doc",
  });
  input.plan.documents.push({ id: "private-doc", name: "private-name" });
  input.options.sensitive = ["private-preference"];
  preview.picks[0].review = ["private-review"];
  const before = structuredClone([input, preview]);
  const result = studyExport(input, preview, "en");
  const json = JSON.stringify(result);
  assert.doesNotMatch(
    json,
    /private-|PAST|DROP|course-1|courseId|documentId|grade|priorCredits|treeId|publication/,
  );
  assert.deepEqual(
    result.terms.map((r) => [r.term, r.knownCredits, r.totalLoad]),
    [
      ["1272", 3, 3],
      ["1278", 3, 3],
      ["1282", 0, 3],
      ["1288", 0, 0],
    ],
  );
  const [existing, suggested, forecast] = result.terms.flatMap(
    (term) => term.courses,
  );
  assert.equal(existing.source, "existing");
  assert.equal(existing.title, "TEST 1210 title");
  assert.equal(existing.credits, 3);
  assert.equal(suggested.source, "suggested");
  assert.equal(suggested.needsReview, true);
  assert.equal(forecast.credits, null);
  assert.equal(forecast.estimatedHours, 3);
  assert.equal(forecast.observedTerm, "1272");
  assert.deepEqual([input, preview], before);
});

test("current edits use the selected course and teaching campus, retain the term campus and reserve field work only once", () => {
  const input = example();
  const preview = solveReference(input);
  const other = {
    ...input.catalog,
    campus: "MNS",
    offerings: [
      {
        ...input.catalog.offerings[0],
        campus: "MNS",
        code: "EDIT 2222",
        term: "1278",
        title: "Alternative",
      },
    ],
  };
  input.catalogs = [other];
  Object.assign(preview.picks[0], {
    code: "EDIT 2222",
    campus: "MNS",
    conditional: true,
  });
  Object.assign(preview.terms[1], {
    reservedHours: 5,
    practicum: {
      code: "EDIT 4189",
      seminar: "EDIT 2222",
      hours: 5,
      path: "private-path",
    },
  });
  const result = studyExport(input, preview, "zh");
  const row = result.terms[1];
  assert.equal(row.label, "2027 秋季");
  assert.equal(row.homeCampus, "COL");
  assert.equal(row.totalLoad, 8);
  assert.equal(row.knownCredits, 3);
  assert.equal(row.reservedHours, 5);
  assert.equal(row.courses[0].title, "Alternative");
  assert.equal(row.courses[0].campus, "MNS");
  assert.equal(row.courses[0].needsReview, true);
  assert.deepEqual(
    row.courses.map((c) => c.code),
    ["EDIT 2222", "EDIT 4189"],
  );
  assert.equal(row.courses[1].credits, null);
  assert.equal(row.courses[1].estimatedHours, 5);
  assert.doesNotMatch(JSON.stringify(result), /private-path|TEST 2210/);
});

test("an unresolved existing load is never displayed as an empty zero-credit semester", () => {
  const input = example();
  record(input, "MISS 1000", "planned", "Spring2027", 14);
  const { terms } = studyExport(input, solveReference(input), "en");
  assert.equal(terms[0].blocked, true);
  assert.equal(terms[0].totalLoad, null);
  assert.equal(terms[0].courses.find((c) => c.code === "TEST 1210").credits, 3);
  assert.equal(
    terms[0].courses.find((c) => c.code === "MISS 1000").credits,
    null,
  );
});

test("page breaks keep semester groups together and repeat headers for an unusually long term", () => {
  const input = example();
  const { terms } = studyExport(input, solveReference(input), "en");
  const source = terms[0].courses[0];
  terms[0].courses = Array.from({ length: 42 }, (_, i) => ({
    ...source,
    code: "TEST " + (1000 + i),
  }));
  const pages = studyPages(terms);
  assert.ok(pages.length >= 3);
  assert.equal(pages[1][0].continued, true);
  assert.deepEqual(
    pages.flat(2).flatMap((r) => r.courses),
    terms.flatMap((r) => r.courses),
  );
  assert.deepEqual(
    pages
      .flat()
      .filter((r) => !r.continued)
      .map((r) => r.term),
    ["1272", "1278", "1282", "1288"],
  );
  assert.equal(studyPages(terms.slice(1)).length, 1);
});

test("the credit target distinguishes a user's choice from a program floor and public guidance omits private IDs", () => {
  const input = example();
  const preview = solveReference(input);
  Object.assign(input.tree.program, {
    category: "major",
    college: "Business",
    code: "INFOSYS-BS",
    degree: "Bachelor of Science",
  });
  input.options.degree = {
    target: 136,
    entry: "1272",
    graduation: "1288",
    admission: "admitted",
    education: "auto",
  };
  preview.budget = { goal: 136, earned: 55, carry: 7 };
  const result = studyExport(input, preview, "en");
  assert.deepEqual(result.degreeTarget, { credits: 136, basis: "custom" });
  assert.ok(
    result.entryGuidance?.some((note) => note.detail.includes("BUSADM 1200")),
  );
  assert.deepEqual(Object.keys(result.entryGuidance[0]).sort(), [
    "detail",
    "source",
    "title",
  ]);
  assert.ok(!JSON.stringify(result).includes('"earned"'));
});

test("wrapped titles count toward a page break before the next semester", () => {
  const input = example();
  const { terms } = studyExport(input, solveReference(input), "en");
  const source = terms[0].courses[0];
  terms[0].courses = Array(10).fill(source);
  const pages = studyPages(terms, () => 2);
  assert.deepEqual(
    pages[0].map((section) => section.term),
    ["1272"],
  );
  assert.equal(pages[1][0].term, "1278");
});
